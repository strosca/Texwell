//! Git für das offene Projekt: Änderungen, Commit, Push, Pull und Konflikte.
//! Texwell ruft das installierte Git auf. Die Anmeldung übernimmt der Git Credential Manager,
//! Texwell sieht dabei weder Passwort noch Schlüssel.

#[cfg(test)]
mod tests;

use crate::{
    dateien::{Ergebnis, Gespeichert, aufloesen, atomar, befehle::Offen, bytes_speichern, fehler, ist_verborgen, stand_von},
    kompilieren::{Orte, prozess::ohne_fenster},
};
use serde::Serialize;
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Mutex, mpsc},
    time::{Duration, Instant},
};
use tauri::State;

/// Schreibende Befehle laufen nie gleichzeitig.
#[derive(Default)]
pub struct Schreibtisch(Mutex<()>);

const KURZ: Duration = Duration::from_secs(60);
/// Beim ersten Mal öffnet sich die Anmeldung im Browser, das dauert.
const NETZ: Duration = Duration::from_secs(10 * 60);
/// Größere Dateien nimmt GitHub nicht an, und aus einem Commit bekommt man sie nur schwer wieder heraus.
const MAX_GITHUB: u64 = 100 * 1024 * 1024;
const KEIN_GIT: &str = "Git ist auf diesem PC nicht installiert.";

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Aenderung {
    pfad: String,
    /// `neu`, `geaendert`, `weg` oder `konflikt`.
    art: &'static str,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Commit {
    id: String,
    /// Mehrere nach dem Zusammenführen.
    eltern: Vec<String>,
    titel: String,
    /// Millisekunden seit 1970.
    zeit: u64,
    /// Liegt schon auf GitHub.
    oben: bool,
    /// Steckt im Projekt. Sonst liegt er nur auf GitHub und fehlt hier noch.
    hier: bool,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Uebersicht {
    /// Ist Git installiert?
    git: bool,
    /// Gehört das Projekt schon zu einem Repository?
    repository: bool,
    /// Gesetzt, wenn das Projekt nur ein Teil eines größeren Repositorys ist.
    groesser: Option<String>,
    /// Leer, wenn gerade kein Zweig gewählt ist.
    zweig: Option<String>,
    /// Adresse ohne Zugangsdaten.
    adresse: Option<String>,
    /// Commits, die noch nicht auf GitHub liegen.
    voraus: usize,
    /// Mitten im Zusammenführen nach einem Pull.
    zusammenfuehren: bool,
    /// Weiß Git, wer du bist?
    person: bool,
    aenderungen: Vec<Aenderung>,
    commits: Vec<Commit>,
    pdf: Option<Pdf>,
}

/// Das fertige PDF, das beim Commit neben die Hauptdatei kopiert wird.
#[derive(Serialize, Debug, PartialEq)]
pub struct Pdf {
    pfad: String,
    /// Anders als das zuletzt eingecheckte.
    neu: bool,
    /// Dort liegt schon eine Datei, die in keinem Commit steckt. Vor dem Ersetzen fragen.
    fremd: bool,
}

struct Antwort {
    ok: bool,
    aus: Vec<u8>,
    meldung: String,
}

impl Antwort {
    fn text(&self) -> String {
        String::from_utf8_lossy(&self.aus).trim().to_string()
    }
}

fn programm() -> Option<PathBuf> {
    let im_pfad = std::env::var_os("PATH").into_iter().flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>());
    let ueblich = [("ProgramFiles", "Git/cmd"), ("LOCALAPPDATA", "Programs/Git/cmd")].into_iter().filter_map(|(v, o)| Some(PathBuf::from(std::env::var_os(v)?).join(o)));
    im_pfad.chain(ueblich).filter(|o| o.is_absolute()).map(|o| o.join(if cfg!(windows) { "git.exe" } else { "git" })).find(|d| d.is_file())
}

struct Git {
    programm: PathBuf,
    projekt: PathBuf,
}

impl Git {
    fn neu(projekt: &Path) -> Ergebnis<Self> {
        Ok(Self { programm: programm().ok_or(KEIN_GIT)?, projekt: projekt.into() })
    }

    /// Bewusst ohne Job-Objekt: Die Anmeldung kann den Browser starten, und der soll danach offen bleiben.
    fn roh(&self, args: &[&str], eingabe: Option<&[u8]>, hoechstens: Duration) -> Ergebnis<Antwort> {
        let nicht = |e: std::io::Error| fehler("Git ließ sich nicht starten", e);
        let mut b = Command::new(&self.programm);
        // Ein `fsmonitor` in den Einstellungen des Ordners wäre ein Programm, das schon beim Nachsehen startet.
        b.args(["-c", "core.fsmonitor=false", "-c", "core.quotepath=false"]).args(args).current_dir(&self.projekt);
        for weg in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"] {
            b.env_remove(weg);
        }
        b.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0").env("GIT_LITERAL_PATHSPECS", "1").env("GIT_OPTIONAL_LOCKS", "0").env("GIT_EDITOR", "true");
        b.stdin(if eingabe.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::piped());
        ohne_fenster(&mut b);
        let mut kind = b.spawn().map_err(nicht)?;
        if let (Some(mut ziel), Some(e)) = (kind.stdin.take(), eingabe) {
            let e = e.to_vec();
            std::thread::spawn(move || ziel.write_all(&e));
        }
        fn lesen(mut quelle: impl Read + Send + 'static) -> mpsc::Receiver<Vec<u8>> {
            let (fertig, warten) = mpsc::channel();
            std::thread::spawn(move || {
                let mut alles = Vec::new();
                let _ = quelle.read_to_end(&mut alles);
                let _ = fertig.send(alles);
            });
            warten
        }
        let (aus, meldung) = (lesen(kind.stdout.take().unwrap()), lesen(kind.stderr.take().unwrap()));
        let beginn = Instant::now();
        let mut pause = 2;
        let status = loop {
            if let Some(s) = kind.try_wait().map_err(nicht)? {
                break s;
            }
            if beginn.elapsed() > hoechstens {
                let _ = kind.kill();
                let _ = kind.wait();
                return Err("Git hat zu lange nicht geantwortet.".into());
            }
            std::thread::sleep(Duration::from_millis(pause));
            pause = (pause * 2).min(50);
        };
        // Ein Hilfsprogramm kann die Leitung offen halten, obwohl Git fertig ist.
        let holen = |r: mpsc::Receiver<Vec<u8>>| r.recv_timeout(Duration::from_secs(10)).map_err(|_| "Git hat nicht vollständig geantwortet.".to_string());
        Ok(Antwort { aus: holen(aus)?, meldung: String::from_utf8_lossy(&holen(meldung).unwrap_or_default()).trim().to_string(), ok: status.success() })
    }

    fn fragen(&self, args: &[&str]) -> Ergebnis<Antwort> {
        self.roh(args, None, KURZ)
    }

    fn tun(&self, args: &[&str]) -> Ergebnis<Antwort> {
        geklappt(self.fragen(args)?)
    }

    /// Mit einer Pfadliste, die für die Befehlszeile zu lang sein kann.
    fn mit_pfaden(&self, args: &[&str], pfade: &[String]) -> Ergebnis<Antwort> {
        let alle = [args, &["--pathspec-from-file=-", "--pathspec-file-nul"]].concat();
        geklappt(self.roh(&alle, Some(pfade.join("\0").as_bytes()), NETZ)?)
    }

    fn einstellung(&self, name: &str) -> Option<String> {
        self.fragen(&["config", "--get", name]).ok().filter(|a| a.ok).map(|a| a.text()).filter(|t| !t.is_empty())
    }

    fn gibt_es(&self, was: &str) -> bool {
        self.fragen(&["rev-parse", "--verify", "--quiet", was]).is_ok_and(|a| a.ok)
    }

    fn fern(&self) -> Option<String> {
        self.einstellung("remote.origin.url")
    }

    fn zweig(&self) -> Option<String> {
        self.fragen(&["symbolic-ref", "--quiet", "--short", "HEAD"]).ok().filter(|a| a.ok).map(|a| a.text())
    }
}

fn geklappt(a: Antwort) -> Ergebnis<Antwort> {
    if a.ok { Ok(a) } else { Err(erklaeren(&if a.meldung.is_empty() { a.text() } else { a.meldung })) }
}

/// Übersetzt, was Git meldet. Unbekanntes steht unverändert da.
fn erklaeren(roh: &str) -> String {
    let klein = roh.to_lowercase();
    let hat = |teile: &[&str]| teile.iter().any(|t| klein.contains(t));
    // Dateinamen rückt Git mit einem Tabulator ein.
    let dateien = || roh.lines().filter_map(|z| z.strip_prefix('\t')).map(str::trim).collect::<Vec<_>>().join(", ");
    if hat(&["would be overwritten"]) {
        return format!("Diese Dateien hast du seit dem letzten Commit geändert, und auf GitHub sind sie auch anders: {}. Mach erst einen Commit, dann „Pull“.", dateien());
    }
    if hat(&["gh007", "push would publish a private email"]) {
        return "GitHub lehnt den Push ab, weil in den Commits deine private E-Mail-Adresse steht. Auf GitHub unter „Settings“, „Emails“ findest du eine Ersatzadresse. Trag sie in Git ein, oder schalte die Sperre dort aus.".into();
    }
    if hat(&["gh001", "file size limit"]) {
        return "GitHub nimmt keine Dateien über 100 MB an, und eine davon steckt in einem Commit.".into();
    }
    if hat(&["fetch first", "non-fast-forward", "tip of your current branch is behind"]) {
        return "Auf GitHub liegt etwas Neueres. Klick erst auf „Pull“, dann noch einmal auf „Push“.".into();
    }
    if hat(&["could not resolve host", "failed to connect", "couldn't connect", "connection timed out", "network is unreachable"]) {
        return "Keine Verbindung zu GitHub. Bist du im Internet?".into();
    }
    if hat(&["repository not found", "does not appear to be a git repository", "error: 404"]) {
        return "Dieses Repository gibt es nicht, oder dein Konto hat keinen Zugriff darauf. Stimmt die Adresse?".into();
    }
    if hat(&["authentication failed", "terminal prompts disabled", "could not read username", "could not read password", "permission denied", "error: 403", "user cancelled", "canceled"]) {
        return "Die Anmeldung bei GitHub hat nicht geklappt. Versuch es noch einmal, dann öffnet sich das Fenster zum Anmelden wieder.".into();
    }
    if hat(&["index.lock", "another git process"]) {
        return "Ein anderes Programm benutzt gerade Git in diesem Ordner. Warte kurz und versuch es noch einmal.".into();
    }
    if hat(&["dubious ownership"]) {
        return "Der Ordner gehört einem anderen Windows-Konto. Git fasst ihn deshalb nicht an.".into();
    }
    format!("Git meldet: {roh}")
}

/// Zeigt eine Adresse ohne Benutzername und Passwort, die darin stecken können.
fn ohne_zugang(adresse: &str) -> String {
    match adresse.split_once("://") {
        Some((art, rest)) => {
            let ende = rest.find('/').unwrap_or(rest.len());
            let host = rest[..ende].rsplit('@').next().unwrap_or_default();
            format!("{art}://{host}{}", &rest[ende..])
        }
        None => adresse.to_string(),
    }
}

/// Die Seite des Repositorys im Browser.
fn seite(adresse: &str) -> Option<String> {
    let a = ohne_zugang(adresse);
    let a = match a.strip_prefix("git@").and_then(|r| r.split_once(':')) {
        Some((host, pfad)) => format!("https://{host}/{pfad}"),
        None => a,
    };
    let a = a.strip_suffix(".git").unwrap_or(&a);
    let gut = a.starts_with("https://") && a.chars().all(|c| c.is_ascii_alphanumeric() || "/:.-_~".contains(c));
    gut.then(|| a.to_string())
}

/// Nimmt nur Adressen, die Git über das Netz öffnet. Andere wie `ext::` könnten Programme starten.
fn adresse_pruefen(adresse: &str) -> Ergebnis<String> {
    let a = adresse.trim().trim_end_matches('/');
    if a.split_once("://").is_some_and(|(_, r)| r.split('/').next().unwrap_or_default().contains('@')) {
        return Err("Bitte die Adresse ohne Benutzername und Passwort angeben. Angemeldet wird später im Browser.".into());
    }
    let teile = a.strip_prefix("https://").map(|r| r.split('/').filter(|t| !t.is_empty()).count()).unwrap_or(0);
    if teile < 3 || seite(a).is_none() {
        return Err("Die Adresse sieht so aus: https://github.com/name/projekt".into());
    }
    Ok(a.to_string())
}

/// Liest `git status --porcelain=v2 -z`. Pfade kommen ab dem Projektordner zurück.
fn status_lesen(roh: &[u8], vorsatz: &str) -> Vec<Aenderung> {
    let text = String::from_utf8_lossy(roh);
    let mut liste: Vec<Aenderung> = text
        .split('\0')
        .filter_map(|z| {
            let (kopf, felder) = (z.split(' ').next()?, z.splitn(11, ' ').collect::<Vec<_>>());
            let xy = felder.get(1).copied().unwrap_or_default();
            let (art, pfad) = match kopf {
                "?" => ("neu", z.get(2..)?),
                "1" => (if xy.ends_with('D') || xy == "D." { "weg" } else if xy.starts_with('A') { "neu" } else { "geaendert" }, z.splitn(9, ' ').nth(8)?),
                "u" => ("konflikt", *felder.get(10)?),
                _ => return None,
            };
            let pfad = pfad.strip_prefix(vorsatz)?;
            (!pfad.split('/').any(ist_verborgen)).then(|| Aenderung { pfad: pfad.into(), art })
        })
        .collect();
    // Aus dem Index gelöscht, liegt aber noch da: Git meldet das doppelt.
    liste.sort_by_cached_key(|a| (a.art != "konflikt", a.pfad.to_lowercase()));
    liste.dedup_by(|b, a| a.pfad == b.pfad && { a.art = "geaendert"; true });
    liste
}

impl Git {
    /// Was sich im Projekt seit dem letzten Commit geändert hat.
    fn aenderungen(&self, vorsatz: &str) -> Ergebnis<Vec<Aenderung>> {
        let a = self.tun(&["status", "--porcelain=v2", "-z", "--untracked-files=all", "--no-renames", "--ignore-submodules=all", "--", "."])?;
        Ok(status_lesen(&a.aus, vorsatz))
    }

    /// Ordner des Projekts innerhalb des Repositorys, leer oder mit `/` am Ende. `None`: kein Repository.
    fn vorsatz(&self) -> Ergebnis<Option<String>> {
        let a = self.fragen(&["rev-parse", "--show-prefix"])?;
        if a.ok {
            return Ok(Some(a.text()));
        }
        if a.meldung.contains("not a git repository") { Ok(None) } else { Err(erklaeren(&a.meldung)) }
    }

    fn mitten_drin(&self) -> bool {
        self.gibt_es("MERGE_HEAD")
    }

    fn pdf(&self, haupt: &str, aenderungen: &[Aenderung]) -> Ergebnis<Option<Pdf>> {
        let Ok(fertig) = fs::read(Orte::neu(&self.projekt, haupt)?.anzeige("pdf")) else { return Ok(None) };
        let pfad = pdf_pfad(haupt);
        let alt = fs::read(self.projekt.join(&pfad)).ok();
        let eingecheckt = !aenderungen.iter().any(|a| a.pfad == pfad) && self.fragen(&["ls-files", "--error-unmatch", "--", &pfad])?.ok;
        let gleich = alt.as_ref().is_some_and(|a| *a == fertig);
        Ok(Some(Pdf { neu: !gleich || !eingecheckt, fremd: alt.is_some() && !gleich && !eingecheckt, pfad }))
    }

    fn lesen(&self, haupt: Option<&str>) -> Ergebnis<Uebersicht> {
        let Some(vorsatz) = self.vorsatz()? else { return Ok(Uebersicht { git: true, ..Default::default() }) };
        let mut aenderungen = self.aenderungen(&vorsatz)?;
        let pdf = haupt.map(|h| self.pdf(h, &aenderungen)).transpose()?.flatten();
        if let Some(p) = &pdf {
            aenderungen.retain(|a| a.pfad != p.pfad || a.art == "konflikt");
        }
        let oben = self.oben();
        let liste = |bereich: String| -> Option<Vec<String>> { Some(self.tun(&["rev-list", "-n", "1000", &bereich]).ok()?.text().lines().map(str::to_string).collect()) };
        let offen = oben.as_ref().and_then(|o| liste(format!("{o}..HEAD")));
        let fremd = oben.as_ref().and_then(|o| liste(format!("HEAD..{o}"))).unwrap_or_default();
        // `--parents` verbindet Commits auch dann, wenn dazwischen welche ohne Dateien des Projekts fehlen.
        let mut args = vec!["log", "-n", "100", "--date-order", "--parents", "--format=%H%x1f%P%x1f%ct%x1f%s", "HEAD"];
        args.extend(oben.as_deref());
        args.push("--");
        if !vorsatz.is_empty() {
            args.push(".");
        }
        let log = self.fragen(&args)?;
        let commits: Vec<Commit> = if log.ok { log.text() } else { String::new() }
            .lines()
            .filter_map(|z| {
                let t: Vec<&str> = z.splitn(4, '\u{1f}').collect();
                Some(Commit {
                    id: t[0].into(),
                    eltern: t.get(1)?.split_whitespace().map(str::to_string).collect(),
                    zeit: t.get(2)?.parse::<u64>().ok()? * 1000,
                    titel: t.get(3)?.to_string(),
                    oben: offen.as_ref().is_some_and(|o| !o.iter().any(|h| h == t[0])),
                    hier: !fremd.iter().any(|h| h == t[0]),
                })
            })
            .collect();
        // Noch nie hochgeladen: Dann fehlt oben alles.
        let voraus = match &offen {
            Some(o) => o.len(),
            None => self.fragen(&["rev-list", "--count", "HEAD"]).ok().filter(|a| a.ok).and_then(|a| a.text().parse().ok()).unwrap_or(0),
        };
        Ok(Uebersicht {
            git: true,
            repository: true,
            groesser: if vorsatz.is_empty() { None } else { Some(self.tun(&["rev-parse", "--show-toplevel"])?.text()) },
            zweig: self.zweig(),
            adresse: self.fern().map(|f| ohne_zugang(&f)),
            voraus,
            zusammenfuehren: self.mitten_drin(),
            person: self.einstellung("user.name").is_some() && self.einstellung("user.email").is_some(),
            aenderungen,
            commits,
            pdf,
        })
    }

    /// Der bekannte Stand auf GitHub für den jetzigen Zweig.
    fn oben(&self) -> Option<String> {
        let eigener = self.fragen(&["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]).ok().filter(|a| a.ok).map(|a| a.text());
        eigener.or_else(|| self.zweig().map(|z| format!("origin/{z}"))).filter(|o| self.gibt_es(&format!("{o}^{{commit}}")))
    }

    fn einrichten(&self, haupt: Option<&str>) -> Ergebnis<()> {
        if self.vorsatz()?.is_none() {
            self.tun(&["init", "--quiet", "--initial-branch=main"])?;
        }
        ignorieren(&self.projekt, haupt)
    }

    fn verbinden(&self, adresse: &str) -> Ergebnis<()> {
        let adresse = adresse_pruefen(adresse)?;
        let tun = if self.fern().is_some() { "set-url" } else { "add" };
        self.tun(&["remote", tun, "origin", &adresse]).map(drop)
    }

    /// Checkt nur ein, was genannt ist. Was sonst geändert oder vorgemerkt ist, bleibt, wie es ist.
    fn commit(&self, nachricht: &str, mut pfade: Vec<String>, haupt: Option<&str>, pdf_ersetzen: bool) -> Ergebnis<()> {
        let vorsatz = self.vorsatz()?.ok_or("Dieses Projekt hat noch kein Repository.")?;
        let mitten = self.mitten_drin();
        let aenderungen = self.aenderungen(&vorsatz)?;
        if aenderungen.iter().any(|a| a.art == "konflikt") {
            return Err("Es sind noch Konflikte offen.".into());
        }
        // Zwischen Anzeige und Klick kann eine Datei wieder so geworden sein wie im letzten Commit.
        pfade.retain(|p| aenderungen.iter().any(|a| a.pfad == *p));
        for p in &pfade {
            let datei = aufloesen(&self.projekt, p)?;
            if fs::metadata(&datei).is_ok_and(|m| m.len() > MAX_GITHUB) {
                return Err(format!("„{p}“ ist größer als 100 MB, das nimmt GitHub nicht an. Wähl die Datei ab."));
            }
        }
        if !pfade.is_empty() {
            self.mit_pfaden(&["add", "-A"], &pfade)?;
        }
        if let Some(h) = haupt
            && let Some(p) = self.pdf(h, &aenderungen)?
            && p.neu
        {
            if p.fremd && !pdf_ersetzen {
                return Err(format!("„{}“ gibt es schon.", p.pfad));
            }
            let (ziel, fertig) = (aufloesen(&self.projekt, &p.pfad)?, fs::read(Orte::neu(&self.projekt, h)?.anzeige("pdf")).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?);
            if fertig.len() as u64 > MAX_GITHUB {
                return Err("Das PDF ist größer als 100 MB, das nimmt GitHub nicht an. Wähl es ab.".into());
            }
            let erwartet = fs::read(&ziel).ok().map(|b| stand_von(&b));
            if bytes_speichern(&ziel, &fertig, erwartet.as_deref())? != (Gespeichert::Ok { stand: stand_von(&fertig) }) {
                return Err(format!("„{}“ ändert sich gerade. Versuch es noch einmal.", p.pfad));
            }
            // `-f`, weil viele Projekte alle PDFs ausschließen.
            self.tun(&["add", "-f", "--", &p.pfad])?;
            pfade.push(p.pfad);
        }
        let text = format!("--message={}", nachricht.trim());
        if mitten {
            return self.roh(&["commit", "--quiet", &text], None, NETZ).and_then(geklappt).map(drop);
        }
        if pfade.is_empty() {
            return Err("Es gibt nichts Neues zum Einchecken.".into());
        }
        self.mit_pfaden(&["commit", "--quiet", "--only", &text], &pfade).map(drop)
    }

    fn push(&self) -> Ergebnis<()> {
        let zweig = self.zweig().ok_or("Gerade ist kein Zweig gewählt, deshalb weiß Git nicht, wohin.")?;
        if !self.gibt_es("HEAD") {
            return Err("Es gibt noch keinen Commit.".into());
        }
        // Ein Zweig kann auf GitHub anders heißen. Ist nichts eingestellt, bekommt er denselben Namen.
        let ziel = self.einstellung(&format!("branch.{zweig}.merge"));
        let fern = self.einstellung(&format!("branch.{zweig}.remote")).filter(|_| ziel.is_some()).unwrap_or("origin".into());
        let was = format!("HEAD:{}", ziel.clone().unwrap_or(format!("refs/heads/{zweig}")));
        let mut args = vec!["push", "--quiet"];
        if ziel.is_none() {
            args.push("--set-upstream");
        }
        args.extend([fern.as_str(), was.as_str()]);
        self.roh(&args, None, NETZ).and_then(geklappt).map(drop)
    }

    /// Nennt, ob Konflikte offen sind (`konflikt`), etwas kam (`neu`) oder nicht (`gleich`).
    fn pull(&self) -> Ergebnis<&'static str> {
        let zweig = self.zweig().ok_or("Gerade ist kein Zweig gewählt.")?;
        if self.mitten_drin() {
            return Err("Der letzte Pull ist noch nicht abgeschlossen.".into());
        }
        let fern = self.einstellung(&format!("branch.{zweig}.remote")).unwrap_or("origin".into());
        self.roh(&["fetch", "--quiet", &fern], None, NETZ).and_then(geklappt)?;
        let Some(oben) = self.oben() else { return Err("Auf GitHub liegt zu diesem Zweig noch nichts.".into()) };
        let vorher = self.fragen(&["rev-parse", "HEAD"])?;
        let mut args = vec!["merge", "--quiet", "--no-edit", "--ff"];
        // Das Repository auf GitHub kann mit einer eigenen README begonnen haben.
        if vorher.ok && !self.fragen(&["merge-base", "HEAD", &oben])?.ok {
            args.push("--allow-unrelated-histories");
        }
        args.push(&oben);
        let a = self.roh(&args, None, NETZ)?;
        if !a.ok {
            return if self.mitten_drin() { Ok("konflikt") } else { geklappt(a).map(|_| "neu") };
        }
        Ok(if self.fragen(&["rev-parse", "HEAD"])?.text() == vorher.text() { "gleich" } else { "neu" })
    }

    /// Eine Fassung der Datei. `basis`: letzter Commit, `meine` und `andere`: die beiden Seiten eines Konflikts.
    fn fassung(&self, pfad: &str, welche: &str) -> Ergebnis<Option<Vec<u8>>> {
        aufloesen(&self.projekt, pfad)?;
        let vor = match welche {
            "basis" => "HEAD:",
            "meine" => ":2:",
            "andere" => ":3:",
            _ => return Err("Unbekannte Fassung.".into()),
        };
        // `./` heißt: ab dem Projektordner, auch wenn das Repository größer ist.
        let a = self.fragen(&["cat-file", "blob", &format!("{vor}./{pfad}")])?;
        Ok(a.ok.then_some(a.aus))
    }

    /// `text`: Die Datei ist fertig bearbeitet. Sonst gilt eine der beiden Seiten ganz.
    fn loesen(&self, pfad: &str, wahl: &str) -> Ergebnis<()> {
        let datei = aufloesen(&self.projekt, pfad)?;
        if wahl == "text" {
            return self.tun(&["add", "-f", "--", pfad]).map(drop);
        }
        match self.fassung(pfad, wahl)? {
            Some(_) => {
                self.tun(&["checkout", "--quiet", if wahl == "meine" { "--ours" } else { "--theirs" }, "--", pfad])?;
                self.tun(&["add", "-f", "--", pfad]).map(drop)
            }
            // Auf dieser Seite wurde die Datei gelöscht.
            None => {
                self.tun(&["rm", "--quiet", "--cached", "--", pfad])?;
                if datei.exists() { trash::delete(&datei).map_err(|e| fehler("Löschen fehlgeschlagen", e)) } else { Ok(()) }
            }
        }
    }
}

fn pdf_pfad(haupt: &str) -> String {
    let stamm = haupt.rsplit_once('.').filter(|(_, e)| !e.contains('/')).map_or(haupt, |t| t.0);
    format!("{stamm}.pdf")
}

/// `.log` und `.out` stehen nur für die Hauptdatei darin: Sonst fehlte eine `messung.log` unbemerkt auf GitHub.
fn ignorieren(projekt: &Path, haupt: Option<&str>) -> Ergebnis<()> {
    const HILFS: &str = "*.aux\n*.toc\n*.lof\n*.lot\n*.bcf\n*.blg\n*.run.xml\n*.fls\n*.fdb_latexmk\n*.synctex.gz\n*.synctex(busy)\n*.nav\n*.snm\n*.vrb\n";
    let datei = projekt.join(".gitignore");
    let alt = match fs::read(&datei) {
        Ok(b) => Some(b),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(fehler("Die .gitignore ist nicht lesbar", e)),
    };
    let neu = match alt {
        Some(alt) if String::from_utf8_lossy(&alt).lines().any(|z| z.trim().trim_matches('/') == ".texwell") => return Ok(()),
        Some(mut alt) => {
            if !alt.is_empty() && !alt.ends_with(b"\n") {
                alt.push(b'\n');
            }
            alt.extend_from_slice(b".texwell/\n");
            alt
        }
        None => {
            let stamm = haupt.map(pdf_pfad).map(|p| p[..p.len() - 4].to_string());
            let eigene = stamm.map(|s| format!("/{s}.log\n/{s}.out\n")).unwrap_or_default();
            format!("# Ausgabe von Texwell\n.texwell/\n\n# Hilfsdateien von LaTeX\n{HILFS}{eigene}\n# Windows\nThumbs.db\ndesktop.ini\n").into_bytes()
        }
    };
    atomar(&datei, &neu).map_err(|e| fehler("Die .gitignore ließ sich nicht schreiben", e))
}

#[tauri::command(async)]
pub fn git_lesen(offen: State<Offen>, projekt: String, haupt: Option<String>) -> Ergebnis<Uebersicht> {
    let ordner = offen.projekt(&projekt)?;
    match programm() {
        None => Ok(Uebersicht::default()),
        Some(programm) => Git { programm, projekt: ordner }.lesen(haupt.as_deref()),
    }
}

#[tauri::command(async)]
pub fn git_einrichten(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String, haupt: Option<String>) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.einrichten(haupt.as_deref())
}

#[tauri::command(async)]
pub fn git_verbinden(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String, adresse: String) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.verbinden(&adresse)
}

/// Name und E-Mail für die Commits dieses Projekts.
#[tauri::command(async)]
pub fn git_person(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String, name: String, mail: String) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    let git = Git::neu(&offen.projekt(&projekt)?)?;
    git.tun(&["config", "--local", "user.name", name.trim()])?;
    git.tun(&["config", "--local", "user.email", mail.trim()]).map(drop)
}

#[tauri::command(async)]
pub fn git_commit(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String, nachricht: String, pfade: Vec<String>, haupt: Option<String>, pdf_ersetzen: bool) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.commit(&nachricht, pfade, haupt.as_deref(), pdf_ersetzen)
}

#[tauri::command(async)]
pub fn git_push(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.push()
}

#[tauri::command(async)]
pub fn git_pull(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String) -> Ergebnis<&'static str> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.pull()
}

/// Nimmt einen Pull mit Konflikten zurück.
#[tauri::command(async)]
pub fn git_zuruecknehmen(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.tun(&["merge", "--abort"]).map(drop)
}

/// Leer, wenn es die Datei in dieser Fassung nicht gibt.
#[tauri::command(async)]
pub fn git_fassung(offen: State<Offen>, projekt: String, pfad: String, welche: String) -> Ergebnis<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(Git::neu(&offen.projekt(&projekt)?)?.fassung(&pfad, &welche)?.unwrap_or_default()))
}

#[tauri::command(async)]
pub fn git_loesen(offen: State<Offen>, tisch: State<Schreibtisch>, projekt: String, pfad: String, wahl: String) -> Ergebnis<()> {
    let _wache = tisch.0.lock().unwrap();
    Git::neu(&offen.projekt(&projekt)?)?.loesen(&pfad, &wahl)
}

/// Öffnet das Repository im Browser oder die Seite zum Anlegen eines neuen. Andere Adressen gehen nicht.
#[tauri::command(async)]
pub fn git_im_browser(offen: State<Offen>, projekt: String, neu: bool) -> Ergebnis<()> {
    let ziel = if neu { Some("https://github.com/new".to_string()) } else { Git::neu(&offen.projekt(&projekt)?)?.fern().as_deref().and_then(seite) };
    let ziel = ziel.ok_or("Zu dieser Adresse gibt es keine Seite im Browser.")?;
    Command::new("rundll32").arg("url.dll,FileProtocolHandler").arg(ziel).spawn().map(drop).map_err(|e| fehler("Der Browser ließ sich nicht öffnen", e))
}
