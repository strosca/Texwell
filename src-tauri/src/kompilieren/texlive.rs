//! TeX Live finden, bei Bedarf einrichten und fehlende Pakete nachladen.

use super::prozess::ausfuehren;
use crate::dateien::{Ergebnis, fehler};
use std::{
    fs,
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

const FERTIG: &str = "texwell-fertig";
/// Ergebnis des Risikotests, Begründung in ENTSCHEIDUNGEN.md.
const GRUNDAUSSTATTUNG: [&str; 11] = [
    "wintools", // pdftocairo, zerlegt PDFs für das Zeichnen
    "latexmk", "synctex", "cm-super", "biber", "xetex", "fontspec", "babel-german", "hyphen-german", "babel-english", "texlive-pkgassist",
];
const MINUTE: u64 = 60;

#[derive(Clone, Debug, PartialEq)]
pub struct Tex {
    pub wurzel: PathBuf,
}

/// Fester Ort ohne Umlaute, damit TeX Live auch bei einem Benutzernamen mit Umlauten läuft.
pub fn eigener_ort() -> PathBuf {
    let daten = std::env::var_os("ProgramData").map_or_else(|| PathBuf::from(r"C:\ProgramData"), PathBuf::from);
    daten.join("Texwell").join("texlive")
}

impl Tex {
    fn aus(wurzel: PathBuf) -> Option<Self> {
        let tex = Tex { wurzel };
        ["latexmk.exe", "synctex.exe", "tlmgr.bat"].iter().all(|p| tex.programm(p).is_file()).then_some(tex)
    }

    pub fn programm(&self, name: &str) -> PathBuf {
        self.wurzel.join("bin").join("windows").join(name)
    }

    /// Programm aus diesem TeX Live, mit dessen Ordner vorn im Suchpfad.
    pub fn befehl(&self, name: &str) -> Command {
        let mut b = Command::new(self.programm(name));
        let mut pfad = vec![self.wurzel.join("bin").join("windows")];
        pfad.extend(std::env::var_os("PATH").iter().flat_map(std::env::split_paths));
        if let Ok(p) = std::env::join_paths(pfad) {
            b.env("PATH", p);
        }
        b
    }
}

/// Ein TeX Live des Nutzers hat Vorrang. Sonst zählt das von Texwell eingerichtete.
pub fn finden() -> Option<Tex> {
    let im_pfad = std::env::var_os("PATH")
        .iter()
        .flat_map(std::env::split_paths)
        .find_map(|p| Tex::aus(p.parent()?.parent()?.to_path_buf()));
    im_pfad.or_else(|| neueste_ausgabe(Path::new(r"C:\texlive"))).or_else(|| {
        let ort = eigener_ort();
        ort.join(FERTIG).is_file().then(|| Tex::aus(ort)).flatten()
    })
}

fn neueste_ausgabe(ordner: &Path) -> Option<Tex> {
    let mut jahre: Vec<PathBuf> = fs::read_dir(ordner)
        .ok()?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().parse::<u16>().is_ok())
        .map(|e| e.path())
        .collect();
    jahre.sort();
    jahre.into_iter().rev().find_map(Tex::aus)
}

pub fn internet() -> bool {
    ("mirror.ctan.org", 443)
        .to_socket_addrs()
        .is_ok_and(|mut a| a.any(|a| TcpStream::connect_timeout(&a, Duration::from_secs(3)).is_ok()))
}

const OHNE_NETZ: &str = "Dafür braucht Texwell einmal Internet. Bitte verbinde dich und versuche es noch mal.";

fn ende_von(ausgabe: &str) -> String {
    let zeilen: Vec<&str> = ausgabe.lines().filter(|z| !z.trim().is_empty()).collect();
    zeilen[zeilen.len().saturating_sub(6)..].join("\n")
}

/// Macht aus der Ausgabe von install-tl und tlmgr einen Fortschritt in Worten.
pub fn fortschritt(zeile: &str) -> Option<String> {
    let (vor, rest) = zeile.split_once('[')?;
    let (zahlen, rest) = rest.split_once(']')?;
    let (nr, von) = zahlen.split(',').next()?.trim().split_once('/')?;
    let (nr, von): (u32, u32) = (nr.trim().parse().ok()?, von.trim().parse().ok()?);
    let name = rest.trim_start_matches(':').trim().trim_start_matches("install:").split_whitespace().next()?;
    (vor.trim().is_empty() || vor.starts_with("Installing")).then(|| format!("Paket {nr} von {von}: {}", name.trim_end_matches(':')))
}

fn veraltet(ausgabe: &str) -> bool {
    ausgabe.contains("tlmgr itself needs to be updated")
}

fn tlmgr(tex: &Tex, args: &[&str], minuten: u64, melden: &dyn Fn(String)) -> Ergebnis<String> {
    let mut zeile = |z: &str| {
        if let Some(f) = fortschritt(z) {
            melden(f);
        }
    };
    let mut lauf = |args: &[&str]| {
        ausfuehren(tex.befehl("tlmgr.bat").args(args), None, Duration::from_secs(minuten * MINUTE), &mut zeile)
            .map_err(|e| fehler("tlmgr ließ sich nicht starten", e))
    };
    let mut e = lauf(args)?;
    // Der Paketmanager verlangt ab und zu, dass er sich zuerst selbst erneuert.
    if veraltet(&e.ausgabe) {
        melden("Der Paketmanager von TeX Live erneuert sich".into());
        lauf(&["update", "--self"])?;
        e = lauf(args)?;
    }
    // Der Erfolgscode von tlmgr.bat ist auch nach einem Abbruch 0.
    let gescheitert = ["Terminating; please see warning above", "returned an error", "An error has occurred"].iter().any(|t| e.ausgabe.contains(t));
    if e.ok && !gescheitert { Ok(e.ausgabe) } else { Err(ende_von(&e.ausgabe)) }
}

/// TeX Live verträgt nur eine Installation zugleich, auch wenn zwei Fenster von Texwell offen sind.
fn einzeln() -> Option<crate::instanz::Riegel> {
    crate::instanz::warten(&std::env::temp_dir().join("texwell-pakete.sperre"))
}

/// Lädt ein bestimmtes Paket.
pub fn nachladen(tex: &Tex, paket: &str, melden: &dyn Fn(String)) -> Ergebnis<()> {
    if !internet() {
        return Err(format!("„{paket}“ fehlt. {OHNE_NETZ}"));
    }
    let _einer = einzeln();
    tlmgr(tex, &["install", paket], 10, melden).map(drop).map_err(|e| fehler(&format!("„{paket}“ ließ sich nicht laden"), e))
}

/// Lädt das Paket, das eine fehlende Datei enthält. `datei` ist nur ein Name wie `siunitx.sty`.
pub fn paket_laden(tex: &Tex, datei: &str, melden: &dyn Fn(String)) -> Ergebnis<()> {
    if !internet() {
        return Err(format!("„{datei}“ fehlt. {OHNE_NETZ}"));
    }
    let _einer = einzeln();
    let helfer = tex.wurzel.join("texmf-dist/tex/latex/texlive-pkgassist/texlive-pkgassist.lua");
    if !helfer.is_file() {
        melden("Texwell lädt die Hilfe für fehlende Pakete".into());
        tlmgr(tex, &["install", "texlive-pkgassist"], 10, melden).map_err(|e| fehler("Die Hilfe für fehlende Pakete ließ sich nicht laden", e))?;
        if !helfer.is_file() {
            return Err(format!("„{datei}“ fehlt, und die Hilfe für fehlende Pakete ließ sich nicht laden."));
        }
    }
    melden(format!("Texwell sucht das Paket mit „{datei}“"));
    // Statt des Projekts bekommt pkgassist eine winzige Probedatei. So braucht es weder den
    // Ausgabeordner zu kennen, noch führt es eine fremde latexmkrc aus.
    let probe = Probe::neu(datei).map_err(|e| fehler("Kein Platz für Zwischendateien", e))?;
    let suchen = || {
        ausfuehren(
            tex.befehl("texlua.exe").arg(&helfer).args(["--engine", "pdflatex", "--tree", "system", "probe.tex"]).current_dir(&probe.0),
            None,
            Duration::from_secs(15 * MINUTE),
            |z| {
                if let Some(p) = z.strip_prefix("texlive-pkgassist: tlmgr install ") {
                    melden(format!("Texwell lädt „{p}“"));
                }
            },
        )
        .map_err(|e| fehler("Die Paketsuche ließ sich nicht starten", e))
    };
    let mut e = suchen()?;
    if !e.ok && veraltet(&e.ausgabe) {
        melden("Der Paketmanager von TeX Live erneuert sich".into());
        tlmgr(tex, &["update", "--self"], 10, melden)?;
        e = suchen()?;
    }
    // Der gemerkte Server kann inzwischen veraltet oder verschwunden sein. Nur im eigenen
    // TeX Live umstellen, die Einstellungen des Nutzers bleiben, wie sie sind.
    for _ in 0..4 {
        if e.ok || !server_schuld(&e.ausgabe) || !tex.wurzel.join(FERTIG).is_file() {
            break;
        }
        melden("Texwell wechselt den Paketserver".into());
        let Some(quelle) = server_waehlen() else { continue };
        tlmgr(tex, &["option", "repository", &quelle], 2, &|_| {})?;
        e = suchen()?;
    }
    match e.ok {
        true => Ok(()),
        false if server_schuld(&e.ausgabe) => {
            Err(format!("„{datei}“ ließ sich nicht nachladen, weil der Paketserver veraltet oder nicht erreichbar ist. Bitte versuche es später noch mal."))
        }
        false if e.ausgabe.contains("No runtime package") => Err(format!("„{datei}“ gibt es in TeX Live nicht. Stimmt der Name?")),
        false => Err(format!("„{datei}“ ließ sich nicht nachladen.\n{}", ende_von(&e.ausgabe))),
    }
}

/// Ein veralteter Server liefert eine leere Suche. Das heißt nicht, dass es das Paket nicht gibt.
fn server_schuld(ausgabe: &str) -> bool {
    ["older than the local installation", "Package lookup failed", "Installation failed", "still missing after installing"].iter().any(|t| ausgabe.contains(t))
}

/// mirror.ctan.org leitet bei jeder Anfrage auf einen anderen Server um. Texwell merkt sich
/// einen festen, sonst mischen sich verschieden alte Bestände.
fn server_waehlen() -> Option<String> {
    let system = system32();
    let e = ausfuehren(
        Command::new(system.join("curl.exe"))
            .args(["-fsSIL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "10", "-o", "NUL", "-w", "%{url_effective}"])
            .arg("https://mirror.ctan.org/systems/texlive/tlnet/install-tl.zip"),
        None,
        Duration::from_secs(30),
        |_| {},
    )
    .ok()?;
    e.ok.then(|| e.ausgabe.trim().strip_suffix("/install-tl.zip").map(str::to_owned)).flatten()
}

fn system32() -> PathBuf {
    PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join("System32")
}

struct Probe(PathBuf);
impl Probe {
    fn neu(datei: &str) -> std::io::Result<Self> {
        let p = Probe(eigener_ort().with_file_name(format!("probe-{}", std::process::id())));
        fs::create_dir_all(&p.0)?;
        let text = format!(
            "\\documentclass{{article}}\n\\IfFileExists{{{datei}}}{{}}{{\\errmessage{{File `{datei}' not found}}}}\n\\begin{{document}}x\\end{{document}}\n"
        );
        fs::write(p.0.join("probe.tex"), text)?;
        Ok(p)
    }
}
impl Drop for Probe {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Richtet ein schlankes TeX Live unter `ziel` ein. `ziel` gehört Texwell allein.
pub fn einrichten(ziel: &Path, melden: &dyn Fn(String)) -> Ergebnis<()> {
    let _einer = einzeln();
    if ziel.join(FERTIG).is_file() {
        return Ok(());
    }
    if !internet() {
        return Err(OHNE_NETZ.into());
    }
    // Reste einer abgebrochenen Einrichtung.
    let raus = ziel.with_extension("einrichten");
    for rest in [ziel, &raus] {
        if rest.exists() {
            fs::remove_dir_all(rest).map_err(|e| fehler("Reste einer früheren Einrichtung ließen sich nicht entfernen", e))?;
        }
    }
    fs::create_dir_all(&raus).map_err(|e| fehler("Der Ordner für TeX Live ließ sich nicht anlegen", e))?;
    let ergebnis = einrichten_in(ziel, &raus, melden);
    let _ = fs::remove_dir_all(&raus);
    ergebnis
}

fn einrichten_in(ziel: &Path, raus: &Path, melden: &dyn Fn(String)) -> Ergebnis<()> {
    let system = system32();
    melden("Texwell lädt das Einrichtungsprogramm von TeX Live".into());
    // curl und tar gehören zu Windows. mirror.ctan.org verteilt auf wechselnde Server,
    // deshalb merken wir uns den gewählten und bleiben für alle Pakete dabei.
    let mut quelle = None;
    for _ in 0..3 {
        let e = ausfuehren(
            Command::new(system.join("curl.exe"))
                .args(["-fsSL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "15", "-w", "%{url_effective}", "-o"])
                .arg(raus.join("install-tl.zip"))
                .arg("https://mirror.ctan.org/systems/texlive/tlnet/install-tl.zip"),
            None,
            Duration::from_secs(10 * MINUTE),
            |_| {},
        )
        .map_err(|e| fehler("Der Download ließ sich nicht starten", e))?;
        if e.ok {
            quelle = e.ausgabe.trim().strip_suffix("/install-tl.zip").map(str::to_owned);
            break;
        }
    }
    let quelle = quelle.ok_or("Der Server von TeX Live ist gerade nicht erreichbar. Bitte versuche es später noch mal.")?;
    let e = ausfuehren(
        Command::new(system.join("tar.exe")).args(["-xf", "install-tl.zip"]).current_dir(raus),
        None,
        Duration::from_secs(5 * MINUTE),
        |_| {},
    )
    .map_err(|e| fehler("Das Entpacken ließ sich nicht starten", e))?;
    let programm = fs::read_dir(raus)
        .ok()
        .and_then(|d| d.flatten().map(|e| e.path().join("install-tl-windows.bat")).find(|p| p.is_file()))
        .filter(|_| e.ok)
        .ok_or("Das Einrichtungsprogramm von TeX Live ist unvollständig.")?;

    let t = ziel.to_string_lossy().replace('\\', "/");
    let profil = raus.join("texwell.profile");
    let text = format!(
        "selected_scheme scheme-basic\nTEXDIR {t}\nTEXMFLOCAL {t}/texmf-local\nTEXMFSYSCONFIG {t}/texmf-config\nTEXMFSYSVAR {t}/texmf-var\nTEXMFHOME {t}/texmf-home\n\
         instopt_portable 1\ninstopt_adjustpath 0\ntlpdbopt_install_docfiles 0\ntlpdbopt_install_srcfiles 0\n"
    );
    fs::write(&profil, text).map_err(|e| fehler("Das Einrichtungsprofil ließ sich nicht schreiben", e))?;
    melden("TeX Live wird eingerichtet".into());
    let e = ausfuehren(
        Command::new(programm).arg("-no-gui").arg("-profile").arg(&profil).arg("-repository").arg(&quelle),
        None,
        Duration::from_secs(60 * MINUTE),
        |z| {
            if let Some(f) = fortschritt(z) {
                melden(format!("TeX Live wird eingerichtet, {f}"));
            }
        },
    )
    .map_err(|e| fehler("Die Einrichtung ließ sich nicht starten", e))?;
    if !e.ok {
        return Err(fehler("TeX Live ließ sich nicht einrichten", ende_von(&e.ausgabe)));
    }
    let tex = Tex { wurzel: ziel.to_path_buf() };
    let mut pakete = vec!["install"];
    pakete.extend(GRUNDAUSSTATTUNG);
    tlmgr(&tex, &pakete, 60, &|f| melden(format!("Grundausstattung, {f}"))).map_err(|e| fehler("Die Grundausstattung ließ sich nicht laden", e))?;
    fs::write(ziel.join(FERTIG), "").map_err(|e| fehler("TeX Live ließ sich nicht abschließen", e))
}
