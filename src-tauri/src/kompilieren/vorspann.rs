//! Merkt sich den geladenen Vorspann. Pakete laden kostet in jedem Durchgang ein paar Sekunden,
//! obwohl sich daran selten etwas ändert. TeX kann seinen Zustand als Format speichern und damit
//! gleich bei `\begin{document}` beginnen.
//!
//! Gebaut wird nebenher, nach einem guten Lauf. Was ein Format nicht behalten kann, erkennt
//! `vorspann.tex` beim Bauen. Dann wird wie immer kompiliert. Geht nur mit pdfLaTeX: XeLaTeX und
//! LuaLaTeX können ihre Schriften nicht speichern.

use super::{Orte, prozess::{Abbruch, ausfuehren}, texlive::Tex};
use crate::dateien::{Eintrag, Ergebnis, atomar, baum, fehler, lesen};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const RAHMEN: &str = include_str!("vorspann.tex");
const HOECHSTENS: Duration = Duration::from_secs(120);

/// Größe und Änderungszeit einer Datei.
type Stempel = (u64, u64);

#[derive(Serialize, Deserialize, Debug)]
struct Merkblatt {
    /// `false`: Dieser Vorspann lässt sich nicht speichern.
    geht: bool,
    /// Hat schon einmal ein Dokument ohne Fehler ergeben.
    bewaehrt: bool,
    /// Alle Dateien, aus denen das Format entstand, auch die aus TeX Live.
    dateien: Vec<(PathBuf, Stempel)>,
}

fn stempel(datei: &Path) -> Option<Stempel> {
    let m = fs::metadata(datei).ok()?;
    Some((m.len(), m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_nanos() as u64))
}

/// Der Text vor `\begin{document}`. `None`, wenn sich die Stelle nicht sicher bestimmen lässt.
fn vorspann_von(haupt: &str) -> Option<&str> {
    let ab = haupt.find("\\begin{document}")?;
    let vorspann = &haupt[..ab];
    let zeile = &vorspann[vorspann.rfind('\n').map_or(0, |n| n + 1)..];
    // Auskommentiert oder Teil einer Definition: Dann beginnt das Dokument woanders.
    let sauber = zeile.trim().is_empty() && vorspann.contains("\\documentclass");
    (sauber && !["\\jobname", "filecontents", "\\DocumentMetadata", "\\begin{document", "\\endinput"].iter().any(|t| vorspann.contains(t))).then_some(vorspann)
}

/// Was im Protokoll des Baus gegen das Format spricht.
fn einwand(log: &str) -> Option<String> {
    if !log.lines().any(|z| z == "TWFERTIG") {
        return Some("unvollständig".into());
    }
    if let Some(z) = log.lines().find(|z| z.starts_with("TWNEIN") || (z.starts_with("! ") && *z != "! OK.")) {
        return Some(z.to_owned());
    }
    // Was schon auf der Seite steht, ginge verloren. Nur die Grundfarbe Schwarz ist harmlos.
    let harmlos = |z: &str| z.trim().is_empty() || z.starts_with("### ") || z.starts_with("\\write-") || z == "\\pdfcolorstack 0 push {0 g 0 G}" || z == "\\pdfcolorstack 0 pop";
    let ab = log.rfind("### vertical mode entered")?;
    log[ab..].lines().take_while(|z| !z.starts_with("prevdepth")).find(|z| !harmlos(z)).map(str::to_owned)
}

const START: &str = "\\input{.texwell/vorspann/start.tex}";
pub fn aufruf(f: &Fertig) -> String {
    format!("-fmt=.texwell/vorspann/{}", f.schluessel)
}

pub struct Vorspann<'a> {
    pub tex: &'a Tex,
    pub orte: &'a Orte,
}

/// Ein brauchbares Format für genau diesen Vorspann.
pub struct Fertig {
    pub schluessel: String,
    pub bewaehrt: bool,
}

impl Vorspann<'_> {
    fn ordner(&self) -> PathBuf {
        self.orte.ordner.join(".texwell").join("vorspann")
    }
    fn ort(&self, schluessel: &str, endung: &str) -> PathBuf {
        self.ordner().join(format!("{schluessel}.{endung}"))
    }

    fn schluessel(&self) -> Option<(String, String)> {
        let haupt = lesen(&self.orte.ordner.join(&self.orte.name)).ok()?.text;
        let vorspann = vorspann_von(&haupt)?;
        // Eine neue Datei kann eine aus TeX Live verdecken. Bilder und Texte können das nicht.
        let mut namen = BTreeSet::new();
        fn sammeln(liste: Vec<Eintrag>, namen: &mut BTreeSet<String>) {
            for e in liste {
                let klein = e.pfad.to_lowercase();
                match e.kinder {
                    Some(k) => sammeln(k, namen),
                    None if ["sty", "cls", "clo", "cfg", "def", "fd", "ldf", "tex", "ltx"].iter().any(|x| klein.ends_with(&format!(".{x}"))) => _ = namen.insert(e.pfad),
                    None => {}
                }
            }
        }
        sammeln(baum(&self.orte.ordner).ok()?, &mut namen);
        // Der Tag zählt mit, weil ein Vorspann das Datum festhalten kann.
        let tag = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs() / 86400;
        let mut h = DefaultHasher::new();
        (RAHMEN, vorspann, &self.orte.stamm, &self.tex.wurzel, namen, tag).hash(&mut h);
        Some((format!("{:016x}", h.finish()), vorspann.to_owned()))
    }

    /// Gilt noch, solange keine der Dateien anders ist als beim Bauen.
    fn merkblatt(&self, schluessel: &str) -> Option<Merkblatt> {
        let m: Merkblatt = serde_json::from_slice(&fs::read(self.ort(schluessel, "json")).ok()?).ok()?;
        m.dateien.iter().all(|(d, s)| stempel(d) == Some(*s)).then_some(m)
    }

    pub fn finden(&self) -> Option<Fertig> {
        let (schluessel, _) = self.schluessel()?;
        let m = self.merkblatt(&schluessel)?;
        (m.geht && self.ort(&schluessel, "fmt").is_file()).then_some(Fertig { schluessel, bewaehrt: m.bewaehrt })
    }

    /// Schreibt die Datei, die das Dokument startet. latexmk sieht daran auch, dass sich der
    /// Vorspann geändert hat: Dessen Dateien kennt es nicht, solange es mit dem Format arbeitet.
    pub fn starten(&self, fertig: Option<&Fertig>) -> Ergebnis<String> {
        let ziel = self.ordner().join("start.tex");
        let text = format!("% {}\n\\twhaupt\n", fertig.map_or("ohne", |f| &f.schluessel));
        if (fertig.is_some() || ziel.is_file()) && fs::read(&ziel).ok().as_deref() != Some(text.as_bytes()) {
            atomar(&ziel, text.as_bytes()).map_err(|e| fehler("Der Vorspann ließ sich nicht vorbereiten", e))?;
        }
        Ok(if fertig.is_some() { START.into() } else { String::new() })
    }

    /// Was der letzte Lauf benutzt hat, ohne etwas zu ändern: Aufruf und Start des Dokuments.
    pub fn zuletzt(&self) -> (Option<String>, String) {
        let ohne = (None, String::new());
        let Some(f) = self.finden().filter(|f| f.bewaehrt) else { return ohne };
        if !super::text(&self.ordner().join("start.tex")).contains(&f.schluessel) {
            return ohne;
        }
        (Some(aufruf(&f)), START.into())
    }

    pub fn vermerken(&self, schluessel: &str, geht: bool) {
        if let Some(m) = self.merkblatt(schluessel) {
            let _ = self.eintragen(schluessel, &Merkblatt { geht, bewaehrt: geht, ..m });
        }
    }

    fn eintragen(&self, schluessel: &str, m: &Merkblatt) -> std::io::Result<()> {
        atomar(&self.ort(schluessel, "json"), &serde_json::to_vec(m)?)
    }

    pub fn vergessen(&self) {
        let _ = fs::remove_dir_all(self.ordner());
    }

    /// Baut das Format, wenn es zu diesem Vorspann noch keines gibt.
    pub fn bauen(&self, abbruch: &Abbruch) -> Ergebnis<()> {
        let io = |e| fehler("Der Vorspann ließ sich nicht speichern", e);
        let Some((schluessel, vorspann)) = self.schluessel() else { return Ok(()) };
        if self.merkblatt(&schluessel).is_some() {
            return Ok(());
        }
        // Ein eigener Ordner je Bau: Ein abgebrochener kann noch Dateien offen halten.
        let bau = self.ordner().join(format!("bau-{schluessel}"));
        fs::create_dir_all(&bau).map_err(io)?;
        let quelle = bau.join("vorspann.tex");
        atomar(&quelle, RAHMEN.replacen("%%VORSPANN%%", &vorspann, 1).as_bytes()).map_err(io)?;
        let dort = format!(".texwell/vorspann/bau-{schluessel}");
        let mut befehl = self.tex.befehl("pdflatex.exe");
        super::umgebung(&mut befehl, self.orte);
        befehl.args(["-ini", "-recorder", "-interaction=nonstopmode"]).arg(format!("-output-directory={dort}")).arg(format!("-jobname={}", self.orte.stamm));
        befehl.arg("&pdflatex").arg(format!("\\input{{{dort}/vorspann.tex}}"));
        let ende = ausfuehren(&mut befehl, Some(abbruch), HOECHSTENS, |_| {}).map_err(io)?;
        if abbruch.ist_ab() {
            let _ = fs::remove_dir_all(&bau);
            return Ok(());
        }
        let datei = |endung: &str| bau.join(format!("{}.{endung}", self.orte.stamm));
        let fls = super::text(&datei("fls"));
        let mut dateien = BTreeSet::new();
        let mut schreibt = false;
        for z in fls.lines() {
            if let Some(d) = z.strip_prefix("INPUT ") {
                let voll = self.orte.ordner.join(d);
                if !voll.starts_with(&bau) && !d.contains(&dort) {
                    dateien.insert(voll);
                }
            } else if let Some(d) = z.strip_prefix("OUTPUT ") {
                // Ein Register oder PDF, das der Vorspann öffnet, wäre nach dem Laden wieder zu.
                schreibt |= !d.ends_with(".log") && !d.ends_with(".fmt");
            }
        }
        // Der Rückgabewert taugt nicht: Für TeX ist auch `\showlists` ein Fehler.
        let geht = !ende.zeit_um && datei("fmt").is_file() && !schreibt && !dateien.is_empty() && einwand(&super::text(&datei("log"))).is_none();
        let dateien = dateien.into_iter().filter_map(|d| stempel(&d).map(|s| (d, s))).collect();
        // Während des Baus geändert: Das Format passt zu keinem Stand sicher.
        if self.schluessel().is_some_and(|(s, _)| s == schluessel) {
            if geht {
                fs::rename(datei("fmt"), self.ort(&schluessel, "fmt")).map_err(io)?;
            }
            self.eintragen(&schluessel, &Merkblatt { geht, bewaehrt: false, dateien }).map_err(io)?;
            self.aufraeumen(&schluessel);
        }
        let _ = fs::remove_dir_all(&bau);
        Ok(())
    }

    /// Ein Format hat rund 10 MB. Es bleibt nur das jüngste.
    fn aufraeumen(&self, behalten: &str) {
        for e in fs::read_dir(self.ordner()).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if !name.contains(behalten) && (name.ends_with(".fmt") || name.ends_with(".json")) {
                let _ = fs::remove_file(e.path());
            } else if name.starts_with("bau-") && !name.contains(behalten) {
                let _ = fs::remove_dir_all(e.path());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vorspann_nur_wenn_eindeutig() {
        assert_eq!(vorspann_von("\\documentclass{a}\n\\usepackage{b}\n\\begin{document}x"), Some("\\documentclass{a}\n\\usepackage{b}\n"));
        assert_eq!(vorspann_von("\\documentclass{a}\n% \\begin{document}\n\\begin{document}x"), None);
        assert_eq!(vorspann_von("\\documentclass{a}\n\\input{\\jobname.cfg}\n\\begin{document}x"), None);
        assert_eq!(vorspann_von("Kapitel"), None);
    }

    #[test]
    fn einwaende_im_protokoll() {
        let liste = |z: &str| format!("### vertical mode entered at line 0\n### current page:\n\\write-{{}}\n### recent contributions:\n\\pdfcolorstack 0 push {{0 g 0 G}}\n{z}prevdepth 0.0\n\n! OK.\nTWFERTIG\n");
        assert_eq!(einwand(&liste("")), None);
        assert_eq!(einwand(&liste("\\pdfcolorstack 0 push {0 0 1 rg}\n")).as_deref(), Some("\\pdfcolorstack 0 push {0 0 1 rg}"));
        assert!(einwand(&format!("TWNEIN \\pdfinfo\n{}", liste(""))).is_some());
        assert!(einwand(&format!("! Undefined control sequence.\n{}", liste(""))).is_some());
        assert!(einwand("abgebrochen").is_some());
    }
}
