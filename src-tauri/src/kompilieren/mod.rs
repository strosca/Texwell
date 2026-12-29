//! LaTeX übersetzen: latexmk starten, alten Lauf abbrechen, fehlende Pakete nachladen, SyncTeX.
//! Hilfsdateien liegen in `.texwell` neben der Hauptdatei. Was die Ansicht zeigt, liegt als
//! Kopie in `.texwell/anzeige`. So bleibt das letzte gute PDF, auch wenn TeX seines verdirbt.

pub mod befehle;
mod diagramme;
mod fortschritt;
pub mod prozess;
mod synctex;
#[cfg(test)]
mod tests;
pub mod texlive;

use crate::dateien::{Eintrag, Ergebnis, atomar, aufloesen, baum, fehler};
use diagramme::{Gedaechtnis, Vorbereitet};
use fortschritt::{Balken, seiten_im};
use prozess::{Abbruch, ausfuehren_mit};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, TryLockError},
    time::{Duration, Instant},
};
use texlive::Tex;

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
    /// Fertige Diagramme wiederverwenden.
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

/// Merkt sich über Läufe hinweg, was gerade passiert.
#[derive(Default)]
pub struct Werkstatt {
    aktuell: Mutex<Option<Abbruch>>,
    arbeit: Mutex<()>,
    /// Hauptdateien, deren letzter Lauf abgebrochen wurde. Ihre Hilfsdateien können halb geschrieben sein.
    unterbrochen: Mutex<HashSet<PathBuf>>,
    /// Dateien, die kein Paket enthält. Nicht bei jedem Speichern erneut im Internet suchen.
    vergeblich: Mutex<HashSet<String>>,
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
    pub ordner: PathBuf,
    pub name: String,
    pub stamm: String,
}

impl Orte {
    pub fn neu(projekt: &Path, haupt: &str) -> Ergebnis<Self> {
        let datei = aufloesen(projekt, haupt)?;
        let teil = |t: Option<&std::ffi::OsStr>| t.map(|t| t.to_string_lossy().into_owned()).unwrap_or_default();
        Ok(Orte { ordner: datei.parent().unwrap_or(projekt).to_path_buf(), name: teil(datei.file_name()), stamm: teil(datei.file_stem()) })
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

/// Das Log soll lange Zeilen nicht umbrechen, sonst lassen sich Pfade nicht lesen.
fn umgebung(befehl: &mut std::process::Command, orte: &Orte) {
    befehl.current_dir(&orte.ordner).env("max_print_line", "10000").env("error_line", "254").env("half_error_line", "238");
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
    let abgebrochen = || Resultat { art: Art::Abgebrochen, log: String::new(), literatur: String::new(), hinweis: None, pdf_trotzdem: false, dauer_ms: 0 };
    let Some(_platz) = werkstatt.platz(abbruch) else { return Ok(abgebrochen()) };

    let schluessel = orte.ordner.join(&orte.name);
    let hilfsordner = orte.ordner.join(".texwell");
    fs::create_dir_all(&hilfsordner).map_err(|e| fehler("Der Ordner für Hilfsdateien ließ sich nicht anlegen", e))?;
    // \include schreibt in gleichnamige Unterordner. latexmk legt sie bei Leerzeichen im Namen nicht an.
    ordner_spiegeln(&baum(&orte.ordner)?, &hilfsordner);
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
        programm: match auftrag.engine {
            Engine::Pdflatex => "pdflatex.exe",
            Engine::Xelatex => "xelatex.exe",
            Engine::Lualatex => "lualatex.exe",
        },
    };
    // Mit einer latexmkrc oder shell-escape kann das Projekt alles verändern, auch den Aufruf selbst.
    let merken = auftrag.merken && !auftrag.shell_escape;
    if auftrag.neu {
        werkstatt.vergeblich.lock().unwrap().clear();
        gedaechtnis.vergessen();
    }
    for _ in 0..RUNDEN {
        melden("Kompiliert".into());
        // Bleibt der Eintrag stehen, wurde der Lauf abgebrochen.
        let halb = !werkstatt.unterbrochen.lock().unwrap().insert(schluessel.clone());
        // Das Merken ist nur Beiwerk: Klappt es nicht, wird normal kompiliert.
        let vorbereitet = if merken { gedaechtnis.vorbereiten(abbruch, HOECHSTENS, melden, &balken).unwrap_or(Vorbereitet::Ohne) } else { Vorbereitet::Ohne };
        if abbruch.ist_ab() {
            return Ok(abgebrochen());
        }
        melden("Kompiliert".into());
        let mut befehl = tex.befehl("latexmk.exe");
        umgebung(&mut befehl, &orte);
        // -norc: Eine latexmkrc ist ein Programm. Sie läuft nur, wenn der Nutzer das erlaubt hat.
        befehl.arg("-norc");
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
        if neu {
            befehl.arg("-gg");
        }
        let mit_liste = matches!(vorbereitet, Vorbereitet::Mit(_));
        if let Vorbereitet::Mit(vorweg) = &vorbereitet {
            // Sonst heißt das PDF wie die Liste, weil TeX sie zuerst liest.
            befehl.arg("-usepretex").arg(format!("-pretex={vorweg}")).arg(format!("-jobname={}", orte.stamm));
        }
        befehl.arg(if orte.name.starts_with('-') { format!("./{}", orte.name) } else { orte.name.clone() });

        let mut laeufe = 0;
        let weiter = |zeile: &str| {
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
        let ende = if let Vorbereitet::Gescheitert(ende) = vorbereitet {
            ende
        } else {
            ausfuehren_mit(&mut befehl, Some(abbruch), HOECHSTENS, weiter, |s| balken.lesen(s)).map_err(|e| fehler("latexmk ließ sich nicht starten", e))?
        };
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
        if ende.ok {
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
        if !geheilt && (halb || kaputte_hilfsdatei(&protokoll)) {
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
