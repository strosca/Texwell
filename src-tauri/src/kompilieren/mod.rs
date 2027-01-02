//! LaTeX übersetzen: latexmk starten, alten Lauf abbrechen, fehlende Pakete nachladen, SyncTeX.
//! Hilfsdateien liegen in `.texwell` neben der Hauptdatei. Was die Ansicht zeigt, liegt als
//! Kopie in `.texwell/anzeige`. So bleibt das letzte gute PDF, auch wenn TeX seines verdirbt.

pub mod abgeschottet;
pub mod befehle;
mod diagramme;
mod fortschritt;
pub mod prozess;
mod synctex;
#[cfg(test)]
mod tests;
pub mod texlive;
mod vorspann;

use crate::dateien::{Eintrag, Ergebnis, atomar, aufloesen, baum, fehler};
use diagramme::{Gedaechtnis, Vorbereitet};
use fortschritt::{Balken, seiten_im};
pub use prozess::Abbruch;
use prozess::ausfuehren_mit;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, TryLockError},
    time::{Duration, Instant},
};
use texlive::Tex;
use vorspann::Vorspann;

const HOECHSTENS: Duration = Duration::from_secs(15 * 60);
/// Mehr fehlende Pakete lädt ein einzelner Lauf nicht nach.
const RUNDEN: usize = 40;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Pdflatex,
    Xelatex,
    Lualatex,
}

impl Engine {
    fn programm(self) -> &'static str {
        match self {
            Engine::Pdflatex => "pdflatex.exe",
            Engine::Xelatex => "xelatex.exe",
            Engine::Lualatex => "lualatex.exe",
        }
    }
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Auftrag {
    /// Hauptdatei ab dem Projektordner.
    pub haupt: String,
    pub engine: Engine,
    /// Erlaubt Dokumenten, Programme zu starten. Nur nach Warnung, pro Projekt.
    pub shell_escape: bool,
    /// Alles neu aufbauen statt nur Geändertes.
    pub neu: bool,
    /// Fertige Diagramme und den geladenen Vorspann wiederverwenden.
    pub merken: bool,
}

#[derive(Serialize, Debug, PartialEq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Art {
    Gut,
    Fehler,
    Abgebrochen,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Resultat {
    pub art: Art,
    pub log: String,
    /// Protokoll von BibTeX oder Biber.
    pub literatur: String,
    /// Warum ein fehlendes Paket nicht kam, oder dass die Zeit um war.
    pub hinweis: Option<String>,
    /// TeX hat trotz Fehlern ein PDF erzeugt.
    pub pdf_trotzdem: bool,
    pub dauer_ms: u64,
}

impl Resultat {
    pub fn abgebrochen() -> Self {
        Resultat { art: Art::Abgebrochen, log: String::new(), literatur: String::new(), hinweis: None, pdf_trotzdem: false, dauer_ms: 0 }
    }
}

/// Merkt sich über Läufe hinweg, was gerade passiert.
#[derive(Default)]
pub struct Werkstatt {
    aktuell: Mutex<Option<Abbruch>>,
    arbeit: Mutex<()>,
    /// Hauptdateien, deren letzter Lauf abgebrochen wurde. Ihre Hilfsdateien können halb geschrieben sein.
    unterbrochen: Mutex<HashSet<PathBuf>>,
    /// Dateien, die kein Paket enthält. Nicht bei jedem Speichern erneut im Internet suchen.
    vergeblich: Mutex<HashSet<String>>,
    /// Womit latexmk zuletzt ganz fertig wurde, je Hauptdatei. Ist alles außer dem Text noch gleich,
    /// genügt meist ein einziger Durchgang.
    rund: Mutex<HashMap<PathBuf, u64>>,
    /// Speichert gerade nebenher einen Vorspann.
    nebenher: Mutex<Option<Abbruch>>,
}

impl Werkstatt {
    /// Bricht den laufenden Lauf ab und meldet den neuen an.
    pub fn anmelden(&self) -> Abbruch {
        let neu = Abbruch::default();
        if let Some(alt) = self.aktuell.lock().unwrap().replace(neu.clone()) {
            alt.ueberholen();
        }
        neu
    }

    pub fn abbrechen(&self) {
        if let Some(alt) = self.aktuell.lock().unwrap().take() {
            alt.abbrechen();
        }
        self.nebenher_beenden(None);
    }

    fn nebenher_beenden(&self, neu: Option<Abbruch>) {
        if let Some(alt) = std::mem::replace(&mut *self.nebenher.lock().unwrap(), neu) {
            alt.abbrechen();
        }
    }

    /// Wartet, bis der vorige Lauf wirklich weg ist. Lädt der gerade ein Paket, dauert das.
    /// Überholte Läufe geben sofort auf, statt Threads zu blockieren.
    fn platz(&self, abbruch: &Abbruch) -> Option<MutexGuard<'_, ()>> {
        loop {
            if abbruch.ist_ab() {
                return None;
            }
            match self.arbeit.try_lock() {
                Ok(p) => return Some(p),
                Err(TryLockError::Poisoned(p)) => return Some(p.into_inner()),
                Err(TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(20)),
            }
        }
    }
}

/// Wo die Dateien einer Hauptdatei liegen.
pub struct Orte {
    pub projekt: PathBuf,
    /// Ordner der Hauptdatei, dort läuft TeX.
    pub ordner: PathBuf,
    pub name: String,
    pub stamm: String,
}

impl Orte {
    pub fn neu(projekt: &Path, haupt: &str) -> Ergebnis<Self> {
        let datei = aufloesen(projekt, haupt)?;
        let teil = |t: Option<&std::ffi::OsStr>| t.map(|t| t.to_string_lossy().into_owned()).unwrap_or_default();
        Ok(Orte { projekt: projekt.to_path_buf(), ordner: datei.parent().unwrap_or(projekt).to_path_buf(), name: teil(datei.file_name()), stamm: teil(datei.file_stem()) })
    }
    /// Weg vom Ordner der Hauptdatei zum Projektordner, etwa `../..`. `None`, wenn es derselbe ist.
    fn hinauf(&self) -> Option<String> {
        let tiefe = self.ordner.strip_prefix(&self.projekt).ok()?.components().count();
        (tiefe > 0).then(|| vec![".."; tiefe].join("/"))
    }
    /// Alle Dateien, so wie TeX sie findet: ab dem Ordner der Hauptdatei, sonst ab dem Projektordner.
    fn auffindbar(&self) -> Ergebnis<BTreeMap<String, PathBuf>> {
        fn sammeln(basis: &Path, liste: Vec<Eintrag>, alle: &mut BTreeMap<String, PathBuf>) {
            for e in liste {
                match e.kinder {
                    Some(k) => sammeln(basis, k, alle),
                    None => _ = alle.entry(e.pfad.clone()).or_insert_with(|| basis.join(&e.pfad)),
                }
            }
        }
        let mut alle = BTreeMap::new();
        sammeln(&self.ordner, baum(&self.ordner)?, &mut alle);
        if self.hinauf().is_some() {
            sammeln(&self.projekt, baum(&self.projekt)?, &mut alle);
        }
        Ok(alle)
    }
    /// Über den Suchpfad findet Biber keine Quellen mit Umlauten im Pfad, nur mit dieser Angabe. Sie geht
    /// aber dem Ordner der Hauptdatei vor. Gibt es eine Quelle an beiden Orten, bleibt sie deshalb weg.
    fn biber_hinauf(&self) -> Ergebnis<Option<String>> {
        let Some(hinauf) = self.hinauf() else { return Ok(None) };
        let alle = self.auffindbar()?;
        let mut quellen = alle.iter().filter(|(p, _)| p.to_lowercase().ends_with(".bib"));
        let noetig = quellen.clone().any(|(p, _)| !p.is_ascii());
        let doppelt = quellen.any(|(p, voll)| voll.starts_with(&self.ordner) && self.projekt.join(p) != *voll && self.projekt.join(p).is_file());
        Ok((noetig && !doppelt).then_some(hinauf))
    }
    /// \include schreibt in gleichnamige Unterordner. latexmk legt sie bei Leerzeichen im Namen nicht an.
    fn spiegeln(&self, ziel: &Path) -> Ergebnis<()> {
        ordner_spiegeln(&baum(&self.ordner)?, ziel);
        if self.hinauf().is_some() {
            ordner_spiegeln(&baum(&self.projekt)?, ziel);
        }
        Ok(())
    }
    fn hilfs(&self, endung: &str) -> PathBuf {
        self.ordner.join(".texwell").join(format!("{}.{endung}", self.stamm))
    }
    pub fn anzeige(&self, endung: &str) -> PathBuf {
        self.ordner.join(".texwell").join("anzeige").join(format!("{}.{endung}", self.stamm))
    }
    /// Übernimmt das frische PDF samt SyncTeX in die Ansicht.
    pub fn uebernehmen(&self) -> Ergebnis<()> {
        let tun = || -> std::io::Result<()> {
            fs::create_dir_all(self.anzeige("pdf").parent().unwrap())?;
            if let Ok(sync) = fs::read(self.hilfs("synctex.gz")) {
                atomar(&self.anzeige("synctex.gz"), &sync)?;
            }
            atomar(&self.anzeige("pdf"), &fs::read(self.hilfs("pdf"))?)
        };
        tun().map_err(|e| fehler("Das PDF ließ sich nicht übernehmen", e))
    }
}

impl Orte {
    /// Zeigt das PDF des vorigen Durchgangs, falls es vollständig ist.
    fn zwischenstand(&self) -> bool {
        let ganz = |b: Vec<u8>| b.starts_with(b"%PDF") && b[b.len().saturating_sub(32)..].windows(5).any(|w| w == b"%%EOF");
        fs::read(self.hilfs("pdf")).is_ok_and(ganz) && self.uebernehmen().is_ok()
    }
}

fn text(datei: &Path) -> String {
    fs::read(datei).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default()
}

/// Sucht im Log eine Datei, die zu einem Paket gehören kann. Eigene Kapitel haben die Endung
/// `.tex` und zählen deshalb nicht.
pub fn fehlende_datei(log: &str) -> Option<String> {
    const ENDUNGEN: [&str; 11] = ["sty", "cls", "def", "cfg", "clo", "fd", "ldf", "bbx", "cbx", "lbx", "code.tex"];
    // Nur Fehlerzeilen: Pakete wie biblatex vermerken auch harmlos fehlende Dateien.
    let ist_fehler = |z: &str| z.starts_with("! ") || z.split(": ").next().is_some_and(|v| v.rsplit(':').next().is_some_and(|n| v.contains(':') && !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())));
    log.lines().filter(|z| ist_fehler(z)).find_map(|z| {
        if let Some((_, rest)) = z.split_once("did not find the tikz library '") {
            let name = rest.split('\'').next()?;
            return name.chars().all(|c| c.is_ascii_alphanumeric() || ".-_".contains(c)).then(|| format!("tikzlibrary{name}.code.tex"));
        }
        if !z.contains("not found") && !z.contains("can't find file") {
            return None;
        }
        let ab = z.split_once(['`', '\'', '"'])?.1;
        let name = &ab[..ab.find(['\'', '"', '`'])?];
        let sauber = !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || "._+-".contains(c)) && !name.starts_with('-');
        (sauber && ENDUNGEN.iter().any(|e| name.ends_with(&format!(".{e}")))).then(|| name.to_owned())
    })
}

/// Die Fehler des letzten Durchgangs, wenn LaTeX über alle hinweggekommen ist und das PDF taugt:
/// Es fehlt dann höchstens das Zeichen oder der Befehl selbst. `None` bei allem Ernsteren.
fn kleine_fehler(orte: &Orte) -> Option<Vec<String>> {
    const KLEIN: [&str; 11] = [
        "Undefined control sequence", "Misplaced alignment tab character &", "Extra alignment tab", "Missing $ inserted", "Extra }, or forgotten $", "Missing } inserted", "Too many }'s",
        "Double superscript", "Double subscript", "You can't use `macro parameter character #'", "There's no line here to end",
    ];
    /// Mehr davon heißt meist: Ein Paket fehlt, oder das Dokument ist durcheinander.
    const HOECHSTENS_KLEIN: usize = 25;
    let (log, literatur) = (text(&orte.hilfs("log")), text(&orte.hilfs("blg")));
    if !log.contains("Output written on") || literatur.contains("ERROR - ") || !orte.hilfs("pdf").is_file() {
        return None;
    }
    let mut liste = Vec::new();
    for z in log.lines() {
        let meldung = z.strip_prefix("! ").or_else(|| {
            // `datei.tex:12: Meldung`
            let (vorn, m) = z.split_once(": ")?;
            let (datei, nr) = vorn.rsplit_once(':')?;
            (datei.contains('.') && !nr.is_empty() && nr.bytes().all(|b| b.is_ascii_digit())).then_some(m)
        });
        let Some(m) = meldung else { continue };
        if !KLEIN.iter().any(|k| m.contains(k)) {
            return None;
        }
        liste.push(z.to_owned());
    }
    (!liste.is_empty() && liste.len() <= HOECHSTENS_KLEIN).then_some(liste)
}

/// In Quellen steht oft ein blankes `&`, etwa in „Wiley & Sons“. Dort kann nur das Zeichen gemeint sein,
/// also liest TeX es im Literaturverzeichnis so. Leer, wenn es nicht vorkommt oder eine Quelle Tabellen
/// oder Matrizen enthält.
fn und_in_quellen(orte: &Orte) -> Ergebnis<String> {
    let mut noetig = false;
    for (_, datei) in orte.auffindbar()?.iter().filter(|(p, _)| p.to_lowercase().ends_with(".bib")) {
        let t = text(datei);
        if ["\\begin{", "matrix", "\\cases", "\\halign"].iter().any(|b| t.contains(b)) {
            return Ok(String::new());
        }
        noetig |= t.replace("\\&", "").contains('&');
    }
    if !noetig || orte.stamm.contains(['#', '%', '{', '}', '\\', '^', '~']) {
        return Ok(String::new());
    }
    let bei = |wann: &str, art: u8| format!("\\AddToHook{{file/{wann}}}{{\\edef\\twdatei{{\\detokenize\\expandafter{{\\CurrentFile}}}}\\ifx\\twdatei\\twbbl\\catcode38={art} \\fi}}");
    Ok(format!("\\ifdefined\\AddToHook\\edef\\twbbl{{\\detokenize{{{}.bbl}}}}{}{}\\fi ", orte.stamm, bei("before", 12), bei("after", 4)))
}

/// Bereitet nach einem guten Lauf die nächsten vor: speichert den Vorspann und nimmt geänderte
/// Diagramme auf. Läuft nebenher und hält nichts auf.
pub fn vorarbeiten(tex: &Tex, projekt: &Path, auftrag: &Auftrag, werkstatt: &Werkstatt) -> Ergebnis<()> {
    if !auftrag.merken || auftrag.shell_escape {
        return Ok(());
    }
    let orte = Orte::neu(projekt, &auftrag.haupt)?;
    let abbruch = Abbruch::default();
    werkstatt.nebenher_beenden(Some(abbruch.clone()));
    let vorlauf = Vorspann { tex, orte: &orte };
    let mut start = (None, String::new());
    if auftrag.engine == Engine::Pdflatex {
        // Klappt das nicht, lassen sich die Diagramme trotzdem aufnehmen.
        let _ = vorlauf.bauen(&abbruch);
        start = vorlauf.zuletzt();
    }
    Gedaechtnis { tex, orte: &orte, programm: auftrag.engine.programm() }.nebenher((&start.0, &start.1), &abbruch, HOECHSTENS)
}

/// Alles, was außer dem Text das Ergebnis bestimmt, etwa Literatur und Bilder.
fn drumherum(projekt: &Path, orte: &Orte, art: &str) -> Ergebnis<u64> {
    fn sammeln(basis: &Path, liste: Vec<Eintrag>, eigenes: &str, h: &mut DefaultHasher) {
        for e in liste {
            match e.kinder {
                Some(k) => sammeln(basis, k, eigenes, h),
                None if e.pfad.to_lowercase().ends_with(".tex") => {}
                // Das PDF des Dokuments, das ein Commit ablegt.
                None if e.pfad.rsplit('/').next() == Some(eigenes) => {}
                None => {
                    let m = fs::metadata(basis.join(&e.pfad)).ok();
                    (&e.pfad, m.as_ref().map(|m| m.len()), m.and_then(|m| m.modified().ok())).hash(h);
                }
            }
        }
    }
    let mut h = DefaultHasher::new();
    (art, &orte.name).hash(&mut h);
    sammeln(projekt, baum(projekt)?, &format!("{}.pdf", orte.stamm), &mut h);
    Ok(h.finish())
}

/// Was TeX für den nächsten Durchgang aufschreibt: Verweise, Verzeichnisse, Zitate. Bleibt es
/// gleich, ändert ein weiterer Durchgang nichts mehr.
fn notizen(ordner: &Path) -> BTreeMap<PathBuf, u64> {
    const OHNE: [&str; 7] = [".pdf", ".log", ".fls", ".fdb_latexmk", ".synctex.gz", ".blg", ".xdv"];
    fn sammeln(ordner: &Path, oben: bool, alle: &mut BTreeMap<PathBuf, u64>) {
        for e in fs::read_dir(ordner).into_iter().flatten().flatten() {
            let (pfad, name) = (e.path(), e.file_name().to_string_lossy().into_owned());
            if e.file_type().is_ok_and(|t| t.is_dir()) {
                if !oben || !["anzeige", "gemerkt", "vorspann"].contains(&name.as_str()) {
                    sammeln(&pfad, false, alle);
                }
            } else if !OHNE.iter().any(|x| name.ends_with(x)) {
                let mut h = DefaultHasher::new();
                fs::read(&pfad).ok().hash(&mut h);
                alle.insert(pfad, h.finish());
            }
        }
    }
    let mut alle = BTreeMap::new();
    sammeln(ordner, true, &mut alle);
    alle
}

/// Das Log soll lange Zeilen nicht umbrechen, sonst lassen sich Pfade nicht lesen.
fn umgebung(befehl: &mut std::process::Command, orte: &Orte) {
    befehl.current_dir(&orte.ordner).env("max_print_line", "10000").env("error_line", "254").env("half_error_line", "238");
    // Liegt die Hauptdatei in einem Unterordner, dürfen Pfade auch ab dem Projektordner zählen, wie
    // oft bei Projekten von Overleaf. Nur relativ: Umlaute, `;` oder `$` im Pfad verstünde TeX hier falsch.
    if let Some(hinauf) = orte.hinauf() {
        for name in ["TEXINPUTS", "BIBINPUTS", "BSTINPUTS"] {
            // Das leere Ende steht für die Vorgabe von TeX Live.
            befehl.env(name, format!(".;{hinauf};{}", std::env::var(name).unwrap_or_default()));
        }
    }
}

/// Was die Oberfläche während des Laufs erfährt.
pub struct Melder<'a> {
    pub schritt: &'a dyn Fn(String),
    /// Zwischen 0 und 1, `None` wenn unbekannt.
    pub anteil: &'a dyn Fn(Option<f64>),
    /// Es ist ein PDF zu sehen, das nur noch Verweise nachzieht.
    pub zwischenstand: &'a dyn Fn(),
}

pub fn uebersetzen(tex: &Tex, projekt: &Path, auftrag: &Auftrag, werkstatt: &Werkstatt, abbruch: &Abbruch, melder: &Melder) -> Ergebnis<Resultat> {
    let Melder { schritt: melden, anteil, zwischenstand } = *melder;
    let uhr = Instant::now();
    let orte = Orte::neu(projekt, &auftrag.haupt)?;
    if !orte.ordner.join(&orte.name).is_file() {
        return Err(format!("Die Hauptdatei „{}“ gibt es nicht.", auftrag.haupt));
    }
    let resultat = |art, hinweis| Resultat {
        art,
        log: text(&orte.hilfs("log")),
        literatur: text(&orte.hilfs("blg")),
        hinweis,
        pdf_trotzdem: art == Art::Fehler && orte.hilfs("pdf").is_file(),
        dauer_ms: uhr.elapsed().as_millis() as u64,
    };
    let abgebrochen = Resultat::abgebrochen;
    let Some(_platz) = werkstatt.platz(abbruch) else { return Ok(abgebrochen()) };

    let schluessel = orte.ordner.join(&orte.name);
    let hilfsordner = orte.ordner.join(".texwell");
    fs::create_dir_all(&hilfsordner).map_err(|e| fehler("Der Ordner für Hilfsdateien ließ sich nicht anlegen", e))?;
    orte.spiegeln(&hilfsordner)?;
    let ignorieren = hilfsordner.join(".gitignore");
    if !ignorieren.exists() {
        let _ = fs::write(ignorieren, "*\n");
    }

    let balken = Balken::neu(seiten_im(&text(&orte.hilfs("log"))), anteil);
    let mut neu = auftrag.neu;
    let mut geheilt = auftrag.neu;
    let gedaechtnis = Gedaechtnis {
        tex,
        orte: &orte,
        programm: auftrag.engine.programm(),
    };
    // Mit einer latexmkrc oder shell-escape kann das Projekt alles verändern, auch den Aufruf selbst.
    let merken = auftrag.merken && !auftrag.shell_escape;
    let vorlauf = Vorspann { tex, orte: &orte };
    let mut mit_vorspann = merken && auftrag.engine == Engine::Pdflatex;
    // Was nur mit gespeichertem Vorspann scheiterte, ist vielleicht gar kein Fehler im Text.
    let mut verdacht: Option<(String, Option<Vec<String>>)> = None;
    if auftrag.neu {
        vorlauf.vergessen();
        werkstatt.rund.lock().unwrap().remove(&schluessel);
        werkstatt.vergeblich.lock().unwrap().clear();
        gedaechtnis.vergessen();
    }
    for _ in 0..RUNDEN {
        melden("Kompiliert".into());
        // Bleibt der Eintrag stehen, wurde der Lauf abgebrochen.
        let halb = !werkstatt.unterbrochen.lock().unwrap().insert(schluessel.clone());
        let fertig = if mit_vorspann { vorlauf.finden() } else { None };
        let start = vorlauf.starten(fertig.as_ref())?;
        let format = fertig.as_ref().map(vorspann::aufruf);
        // Das Merken ist nur Beiwerk: Klappt es nicht, wird normal kompiliert.
        let vorbereitet = if merken { gedaechtnis.vorbereiten((&format, &start), abbruch, HOECHSTENS, melden, &balken).unwrap_or(Vorbereitet::Ohne) } else { Vorbereitet::Ohne };
        if abbruch.ist_ab() {
            return Ok(abgebrochen());
        }
        melden("Kompiliert".into());
        let und = und_in_quellen(&orte)?;
        let vorweg = format!("{und}{}{start}", if let Vorbereitet::Mit(v) = &vorbereitet { v.as_str() } else { "" });

        // Meist ändert sich nur Text. Dann genügt ein Durchgang ohne den Umweg über latexmk.
        let stand = drumherum(projekt, &orte, &format!("{:?} {und}{start} {}", auftrag.engine, auftrag.merken))?;
        let rund = werkstatt.rund.lock().unwrap().remove(&schluessel);
        let mut direkt = None;
        let mut genuegt = false;
        if rund == Some(stand) && !neu && !halb && !auftrag.shell_escape && auftrag.engine != Engine::Xelatex && !matches!(vorbereitet, Vorbereitet::Gescheitert(_)) && orte.hilfs("aux").is_file() {
            let vorher = notizen(&hilfsordner);
            let mut befehl = tex.befehl(gedaechtnis.programm);
            umgebung(&mut befehl, &orte);
            befehl.args(&format).args(["-output-directory=.texwell", "-synctex=1", "-interaction=nonstopmode", "-file-line-error"]);
            befehl.arg(format!("-jobname={}", orte.stamm)).arg(format!("{vorweg}\\input{{{}}}", orte.name));
            let ende = ausfuehren_mit(&mut befehl, Some(abbruch), HOECHSTENS, |_| {}, |s| balken.lesen(s)).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
            if abbruch.ist_ab() {
                return Ok(abgebrochen());
            }
            let gut = ende.ok || kleine_fehler(&orte).is_some();
            genuegt = gut && notizen(&hilfsordner) == vorher;
            if gut && !genuegt {
                balken.durchgang();
                if orte.zwischenstand() {
                    zwischenstand();
                }
            }
            if genuegt || !gut {
                direkt = Some(ende);
            }
        }

        let latexmk = |trotzdem: bool| -> Ergebnis<std::process::Command> {
            let mut befehl = tex.befehl("latexmk.exe");
            umgebung(&mut befehl, &orte);
            // -norc: Eine latexmkrc ist ein Programm. Sie läuft nur, wenn der Nutzer das erlaubt hat.
            befehl.arg("-norc");
            if let Some(hinauf) = orte.biber_hinauf()? {
                befehl.arg("-e").arg(format!("$biber='biber --input-directory={hinauf} %O %S';"));
            }
            if auftrag.shell_escape {
                for rc in ["latexmkrc", ".latexmkrc"] {
                    if orte.ordner.join(rc).is_file() {
                        befehl.args(["-r", rc]);
                    }
                }
                befehl.arg("-shell-escape");
            }
            befehl.arg(match auftrag.engine {
                Engine::Pdflatex => "-pdf",
                Engine::Xelatex => "-xelatex",
                Engine::Lualatex => "-lualatex",
            });
            befehl.args(["-outdir=.texwell", "-auxdir=.texwell", "-synctex=1", "-interaction=nonstopmode", "-file-line-error"]);
            if trotzdem {
                // Sonst hört latexmk beim ersten Fehler auf, und Verweise bleiben Fragezeichen.
                befehl.arg("-f");
            } else if neu {
                befehl.arg("-gg");
            }
            if let Some(f) = &format {
                befehl.arg(format!("-latexoption={f}"));
            }
            if !vorweg.is_empty() {
                // Sonst heißt das PDF wie die Liste, weil TeX sie zuerst liest.
                befehl.arg("-usepretex").arg(format!("-pretex={vorweg}")).arg(format!("-jobname={}", orte.stamm));
            }
            befehl.arg(if orte.name.starts_with('-') { format!("./{}", orte.name) } else { orte.name.clone() });
            Ok(befehl)
        };
        let mit_liste = matches!(vorbereitet, Vorbereitet::Mit(_));

        let mut laeufe = 0;
        let mut weiter = |zeile: &str| {
            // latexmk beginnt den nächsten Durchgang, also ist der vorige ohne Fehler durch.
            if zeile.starts_with("Run number ") {
                if !zeile.contains("'biber") && !zeile.contains("'bibtex") && !zeile.contains("'makeindex") {
                    balken.durchgang();
                }
                laeufe += 1;
                if laeufe > 1 && auftrag.engine != Engine::Xelatex && orte.zwischenstand() {
                    zwischenstand();
                }
            }
        };
        let mut ende = if let Vorbereitet::Gescheitert(ende) = vorbereitet {
            ende
        } else if let Some(ende) = direkt {
            ende
        } else {
            ausfuehren_mit(&mut latexmk(false)?, Some(abbruch), HOECHSTENS, &mut weiter, |s| balken.lesen(s)).map_err(|e| fehler("latexmk ließ sich nicht starten", e))?
        };
        let unbewaehrt = fertig.as_ref().is_some_and(|f| !f.bewaehrt);
        if !ende.ok && !genuegt && !unbewaehrt && !ende.zeit_um && !abbruch.ist_ab() && kleine_fehler(&orte).is_some() {
            ende = ausfuehren_mit(&mut latexmk(true)?, Some(abbruch), HOECHSTENS, &mut weiter, |s| balken.lesen(s)).map_err(|e| fehler("latexmk ließ sich nicht starten", e))?;
        }
        if abbruch.ist_ab() {
            return Ok(abgebrochen());
        }
        if ende.zeit_um {
            return Ok(resultat(Art::Fehler, Some("Nach 15 Minuten hat Texwell das Kompilieren beendet. Vermutlich hängt ein Befehl in einer Schleife.".into())));
        }
        werkstatt.unterbrochen.lock().unwrap().remove(&schluessel);
        if mit_liste {
            gedaechtnis.nachbereiten(&text(&orte.hilfs("log")));
        }
        if !ende.ok && let Some(f) = &fertig && !f.bewaehrt {
            mit_vorspann = false;
            verdacht = Some((f.schluessel.clone(), kleine_fehler(&orte)));
            continue;
        }
        let kleine = if ende.ok { None } else { kleine_fehler(&orte) };
        if ende.ok || kleine.is_some() {
            if let Some((s, damals)) = &verdacht {
                // Dieselben kleinen Fehler mit und ohne: Dann liegt es am Text, nicht am Format.
                vorlauf.vermerken(s, kleine.is_some() && *damals == kleine);
            } else if let Some(f) = &fertig && !f.bewaehrt && text(&orte.hilfs("log")).contains(".texwell/vorspann/start.tex") {
                // War nichts zu tun, hat latexmk es gar nicht benutzt.
                vorlauf.vermerken(&f.schluessel, true);
            }
            // Gilt nur, wenn sich in der Zwischenzeit nichts geändert hat.
            if genuegt || drumherum(projekt, &orte, &format!("{:?} {und}{start} {}", auftrag.engine, auftrag.merken))? == stand {
                werkstatt.rund.lock().unwrap().insert(schluessel, stand);
            }
            if orte.hilfs("pdf").is_file() {
                orte.uebernehmen()?;
            }
            return Ok(resultat(Art::Gut, None));
        }
        let mut protokoll = text(&orte.hilfs("log"));
        if protokoll.is_empty() {
            protokoll = ende.ausgabe.clone();
        }
        if let Some(datei) = fehlende_datei(&protokoll) {
            if werkstatt.vergeblich.lock().unwrap().contains(&datei) {
                return Ok(resultat(Art::Fehler, Some(format!("„{datei}“ fehlt und ließ sich vorhin nicht nachladen. „Neu aufbauen“ versucht es noch mal."))));
            }
            if let Err(e) = texlive::paket_laden(tex, &datei, melden) {
                werkstatt.vergeblich.lock().unwrap().insert(datei);
                return Ok(resultat(Art::Fehler, Some(e)));
            }
            werkstatt.vergeblich.lock().unwrap().remove(&datei);
            if abbruch.ist_ab() {
                return Ok(abgebrochen());
            }
            neu = true;
            continue;
        }
        // Halbe Hilfsdateien eines abgebrochenen Laufs erzeugen Fehler, die es im Text nicht gibt.
        // Endete Texwell mitten im Lauf, weiß es davon nichts mehr. latexmk rührt dann nichts an, solange
        // sich keine Datei ändert.
        let steckt_fest = ende.ausgabe.contains("gave an error in previous invocation");
        if !geheilt && (halb || steckt_fest || kaputte_hilfsdatei(&protokoll)) {
            geheilt = true;
            neu = true;
            continue;
        }
        let mut r = resultat(Art::Fehler, None);
        if r.log.is_empty() {
            r.log = ende.ausgabe;
        }
        return Ok(r);
    }
    Ok(resultat(Art::Fehler, Some("Es fehlen ungewöhnlich viele Pakete. Kompiliere noch mal, um weiterzuladen.".into())))
}

fn ordner_spiegeln(liste: &[Eintrag], ziel: &Path) {
    for e in liste {
        if let Some(kinder) = &e.kinder {
            let _ = fs::create_dir(ziel.join(&e.name));
            ordner_spiegeln(kinder, &ziel.join(&e.name));
        }
    }
}

/// Fehlerzeilen, die auf eine von TeX selbst geschriebene Datei zeigen.
fn kaputte_hilfsdatei(log: &str) -> bool {
    log.lines().any(|z| {
        let vorn = z.split(": ").next().unwrap_or("");
        z.contains(".texwell/") && [".aux:", ".toc:", ".out:", ".lof:", ".lot:", ".bbl:"].iter().any(|e| vorn.contains(e))
    })
}
