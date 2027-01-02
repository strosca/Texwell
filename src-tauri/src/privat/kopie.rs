//! Die zensierte Kopie eines Projekts: anlegen, Claudes Änderungen zurückholen, für Claude setzen.
//! In ihr liegt nie etwas, das nicht durch den Zensor ging oder einzeln freigegeben ist.

use super::{Merkzettel, ersatz, zensor::Zensor};
use crate::{
    dateien::{Ergebnis, Format, Gespeichert, alle_dateien, anlegen, aufloesen, baum, fehler, ist_verborgen, lesen, name_pruefen, ohne_hilfsdateien, speichern, stand_von},
    kompilieren::{Abbruch, Engine, abgeschottet, texlive::Tex},
};
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    time::SystemTime,
};

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Art {
    Text,
    Bild,
    Pdf,
    Andere,
}

const BILDER: [&str; 12] = ["png", "jpg", "jpeg", "svg", "eps", "gif", "bmp", "tif", "tiff", "webp", "emf", "wmf"];

fn endung(pfad: &str) -> String {
    Path::new(pfad).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// Alle Dateien, die es in der Kopie geben könnte. Das fertige PDF des Dokuments zeigt den Text und gehört nicht dazu.
pub fn dateien(projekt: &Path) -> Ergebnis<Vec<(String, Art)>> {
    let pfade = ohne_hilfsdateien(projekt)?;
    let da: HashSet<String> = pfade.iter().map(|p| p.to_lowercase()).collect();
    let ergebnis = |p: &str| p.to_lowercase().strip_suffix(".pdf").is_some_and(|s| da.contains(&format!("{s}.tex")));
    Ok(pfade
        .into_iter()
        .filter(|p| !p.split('/').any(|t| t.eq_ignore_ascii_case(".claude")) && !ergebnis(p) && projekt.join(p).is_file())
        .map(|p| {
            let e = endung(&p);
            let art = match e.as_str() {
                "pdf" => Art::Pdf,
                e if BILDER.contains(&e) => Art::Bild,
                _ if lesen(&projekt.join(&p)).is_ok() => Art::Text,
                _ => Art::Andere,
            };
            (p, art)
        })
        .collect())
}

/// Was Texwell über eine Datei der Kopie weiß.
struct Datei {
    /// Pfad im Projekt.
    original: String,
    /// Stand in der Kopie, als Texwell sie zuletzt angesehen hat.
    stand: String,
    /// Der Text dazu, mit den echten Angaben. `None`: kein Text, den Claude ändern darf.
    basis: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Konflikt {
    pub pfad: String,
    /// Der gemeinsame Ausgangspunkt.
    pub basis: String,
    /// Was jetzt im Projekt steht. `None`: gelöscht.
    pub meins: Option<String>,
    pub claudes: String,
    pub stand: Option<String>,
    pub format: Format,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Geholt {
    pub geschrieben: Vec<String>,
    pub konflikte: Vec<Konflikt>,
    /// Änderungen, die Texwell nicht übernimmt, etwa an gesperrten Bildern.
    pub abgelehnt: Vec<String>,
}

pub struct Kopie {
    pub projekt: PathBuf,
    /// Hier arbeitet Claude.
    pub ordner: PathBuf,
    /// Hier setzt Texwell das Dokument für Claude.
    bau: PathBuf,
    pub zettel: Merkzettel,
    pub zensor: Zensor,
    dateien: BTreeMap<String, Datei>,
    /// PDF und Meldungen, die Texwell selbst in die Kopie legt.
    ergebnisse: HashSet<String>,
    /// Bilder und PDFs, die in der Kopie schon richtig liegen: Größe, Zeit, freigegeben.
    bekannt: HashMap<String, (u64, SystemTime, bool)>,
    pub gestellt: bool,
}

fn schreiben(ziel: &Path, inhalt: &[u8]) -> Ergebnis<()> {
    if fs::read(ziel).is_ok_and(|alt| alt == inhalt) {
        return Ok(());
    }
    fs::create_dir_all(ziel.parent().unwrap()).and_then(|_| fs::write(ziel, inhalt)).map_err(|e| fehler("Die Kopie für Claude ließ sich nicht schreiben", e))
}

/// Löscht alles, was nicht in `behalten` steht, und leere Ordner. Verknüpfungen werden nicht verfolgt.
fn aufraeumen(wurzel: &Path, behalten: &HashSet<String>, schonen: &str) -> Ergebnis<()> {
    fn gehen(ordner: &Path, vor: &str, behalten: &HashSet<String>, schonen: &str) -> std::io::Result<()> {
        for e in fs::read_dir(ordner)?.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let pfad = if vor.is_empty() { name } else { format!("{vor}/{name}") };
            if pfad == schonen {
                continue;
            }
            if e.file_type()?.is_dir() {
                gehen(&e.path(), &pfad, behalten, schonen)?;
                let _ = fs::remove_dir(e.path());
            } else if !behalten.contains(&pfad) {
                fs::remove_file(e.path()).or_else(|_| fs::remove_dir(e.path()))?;
            }
        }
        Ok(())
    }
    gehen(wurzel, "", behalten, schonen).map_err(|e| fehler("Die Kopie für Claude ließ sich nicht aufräumen", e))
}

impl Kopie {
    /// `basis`: der Ordner nur für dieses Projekt.
    pub fn neu(projekt: &Path, basis: &Path, zettel: Merkzettel) -> Ergebnis<Self> {
        let (ordner, bau) = (basis.join("projekt"), basis.join("bau"));
        fs::create_dir_all(&ordner).map_err(|e| fehler("Der Ordner für Claude ließ sich nicht anlegen", e))?;
        let zensor = Zensor::neu(&zettel.wort, zettel.formen.clone());
        Ok(Self { projekt: projekt.into(), ordner, bau, zettel, zensor, dateien: BTreeMap::new(), ergebnisse: HashSet::new(), bekannt: HashMap::new(), gestellt: false })
    }

    /// Liest neu, was privat ist. Nennt die Texte des Projekts.
    pub fn lernen(&mut self) -> Ergebnis<Vec<(String, Art, Option<String>)>> {
        let alle: Vec<_> = dateien(&self.projekt)?
            .into_iter()
            .map(|(p, art)| {
                let frei = self.zettel.frei.contains(&p);
                let text = (art == Art::Text || (frei && ["svg", "eps"].contains(&endung(&p).as_str()))).then(|| lesen(&self.projekt.join(&p)).ok()).flatten();
                (p, art, text.map(|t| t.text))
            })
            .collect();
        if self.zettel.wort.is_empty() {
            let texte: Vec<&str> = alle.iter().filter_map(|a| a.2.as_deref()).collect();
            self.zettel.wort = Zensor::freies_wort(&texte).into();
            self.zensor = Zensor::neu(&self.zettel.wort, Vec::new());
        }
        self.zensor.lernen(alle.iter().filter_map(|a| a.2.as_deref()), &self.zettel.begriffe);
        Ok(alle)
    }

    /// Bringt die Kopie auf den Stand des Projekts. `true`, wenn sich darin etwas geändert hat.
    pub fn stellen(&mut self) -> Ergebnis<bool> {
        // Bis alles fertig ist, darf keine Nachricht hinaus.
        self.gestellt = false;
        let mut anders = false;
        let mut neu = BTreeMap::new();
        for (pfad, art, text) in self.lernen()? {
            let quelle = self.projekt.join(&pfad);
            let ort = self.zensor.zu(&pfad)?;
            let ziel = aufloesen(&self.ordner, &ort)?;
            let frei = self.zettel.frei.contains(&pfad);
            if let Some(t) = text {
                let zu = self.zensor.zu(&t)?;
                anders |= fs::read(&ziel).ok().as_deref() != Some(zu.as_bytes());
                schreiben(&ziel, zu.as_bytes())?;
                neu.insert(ort, Datei { original: pfad, stand: stand_von(zu.as_bytes()), basis: Some(t) });
                continue;
            }
            // Ein Text, den Texwell eben noch lesen konnte. Im Zweifel bleibt er draußen.
            if art == Art::Text {
                continue;
            }
            let Ok(m) = fs::metadata(&quelle) else { continue };
            let kennung = (m.len(), m.modified().unwrap_or(SystemTime::UNIX_EPOCH), frei);
            if self.bekannt.get(&pfad) != Some(&kennung) || !ziel.is_file() {
                let Ok(original) = fs::read(&quelle) else { continue };
                let inhalt = if frei { Some(original) } else { ersatz::fuer(&endung(&pfad), &original) };
                let Some(inhalt) = inhalt else { continue };
                schreiben(&ziel, &inhalt)?;
                self.bekannt.insert(pfad.clone(), kennung);
                anders = true;
            }
            let stand = fs::read(&ziel).map(|b| stand_von(&b)).unwrap_or_default();
            neu.insert(ort, Datei { original: pfad, stand, basis: None });
        }
        anders |= self.dateien.keys().any(|p| !neu.contains_key(p));
        self.dateien = neu;
        aufraeumen(&self.ordner, &self.dateien.keys().chain(&self.ergebnisse).cloned().collect(), "")?;
        self.zettel.formen = self.zensor.formen().to_vec();
        self.gestellt = true;
        Ok(anders)
    }

    /// Überträgt, was Claude geändert hat. Geschrieben wird nur, wo der Nutzer seitdem nichts geändert hat.
    pub fn holen(&mut self) -> Ergebnis<Geholt> {
        let mut g = Geholt::default();
        if !self.gestellt {
            return Ok(g);
        }
        let mut pfade = Vec::new();
        alle_dateien(baum(&self.ordner)?, &mut |e| {
            if e.kinder.is_none() && !self.ergebnisse.contains(&e.pfad) {
                pfade.push(e.pfad.clone());
            }
        });
        for ort in pfade {
            let voll = self.ordner.join(&ort);
            let Ok(bytes) = fs::read(&voll) else { continue };
            let stand = stand_von(&bytes);
            let alt = self.dateien.get(&ort);
            if alt.is_some_and(|d| d.stand == stand) {
                continue;
            }
            let pfad = alt.map_or_else(|| self.zensor.auf(&ort), |d| d.original.clone());
            let basis = alt.map(|d| d.basis.clone());
            let text = lesen(&voll).ok().filter(|_| schreibbar(&pfad) && basis != Some(None));
            let claudes = text.map(|t| self.zensor.auf(&t.text));
            self.dateien.insert(ort, Datei { original: pfad.clone(), stand, basis: claudes.clone() });
            let Some(claudes) = claudes else {
                g.abgelehnt.push(pfad);
                continue;
            };
            let ziel = aufloesen(&self.projekt, &pfad)?;
            let (neu, basis) = (basis.is_none(), basis.flatten().unwrap_or_default());
            if neu && !ziel.exists() {
                anlegen(&ziel)?;
                let format = Format::default();
                match speichern(&ziel, &claudes, format, Some(&stand_von(b"")))? {
                    Gespeichert::Ok { .. } => g.geschrieben.push(pfad),
                    Gespeichert::Konflikt { .. } => g.konflikte.push(Konflikt { pfad, basis, meins: None, claudes, stand: None, format }),
                }
                continue;
            }
            let jetzt = if ziel.exists() { Some(lesen(&ziel)?) } else { None };
            let (format, meins, stand) = jetzt.map_or((Format::default(), None, None), |j| (j.format, Some(j.text), Some(j.stand)));
            if meins.as_deref() == Some(&claudes) {
                continue;
            }
            if !neu && meins.as_deref() == Some(&basis) && let Gespeichert::Ok { .. } = speichern(&ziel, &claudes, format, stand.as_deref())? {
                g.geschrieben.push(pfad);
                continue;
            }
            g.konflikte.push(Konflikt { pfad, basis, meins, claudes, stand, format });
        }
        Ok(g)
    }

    /// Spiegelt die Kopie in den Ordner, in dem gesetzt wird. Danach kann Claude weiterarbeiten.
    pub fn zum_setzen(&mut self, haupt: &str) -> Ergebnis<(PathBuf, String)> {
        let haupt = self.zensor.zu(haupt)?;
        let mut da = HashSet::new();
        for pfad in self.dateien.keys() {
            let Ok(b) = fs::read(self.ordner.join(pfad)) else { continue };
            schreiben(&self.bau.join(pfad), &b)?;
            da.insert(pfad.clone());
        }
        let ordner = haupt.rsplit_once('/').map_or(String::new(), |(o, _)| format!("{o}/"));
        aufraeumen(&self.bau, &da, &format!("{ordner}.texwell"))?;
        Ok((self.bau.clone(), haupt))
    }

    /// Legt PDF und Meldungen neben die Hauptdatei der Kopie.
    pub fn ergebnis(&mut self, haupt: &str, pdf: Option<Vec<u8>>, meldungen: &str) -> Ergebnis<()> {
        let stamm = haupt.rsplit_once('.').map_or(haupt, |(s, _)| s);
        for (endung, inhalt) in [("pdf", pdf.as_deref()), ("log", Some(meldungen.as_bytes()))] {
            let pfad = format!("{stamm}.{endung}");
            // Eine gleichnamige Datei des Nutzers geht vor.
            if let Some(inhalt) = inhalt.filter(|_| !self.dateien.contains_key(&pfad)) {
                schreiben(&aufloesen(&self.ordner, &pfad)?, inhalt)?;
                self.ergebnisse.insert(pfad);
            }
        }
        Ok(())
    }
}

/// Darf Claude eine Datei mit diesem Pfad schreiben? `latexmkrc` ist ein Programm und liefe, sobald das Projekt Programme starten darf.
fn schreibbar(pfad: &str) -> bool {
    name_pruefen(pfad).is_ok() && !pfad.split('/').any(|t| ist_verborgen(t) || [".claude", ".latexmkrc", "latexmkrc"].iter().any(|v| t.eq_ignore_ascii_case(v)))
}

/// Führt ein Pfad im Text aus dem Projekt hinaus? `tiefe`: so viele Ordner liegt die Hauptdatei tiefer.
pub fn fuehrt_hinaus(text: &str, tiefe: usize) -> bool {
    let b = text.as_bytes();
    let laufwerk = b.windows(3).enumerate().any(|(i, w)| w[0].is_ascii_alphabetic() && w[1] == b':' && matches!(w[2], b'/' | b'\\') && (i == 0 || !b[i - 1].is_ascii_alphanumeric()));
    let hinauf = text.split(['{', '}', ',', '"', ' ', '\n', '=']).filter(|s| s.contains("..")).any(|s| {
        let mut stand = tiefe as i32;
        s.split(['/', '\\']).any(|t| {
            stand += match t {
                ".." => -1,
                "" | "." => 0,
                _ => 1,
            };
            stand < 0
        })
    });
    laufwerk || hinauf
}

/// Nur was hilft: Fehler und Warnungen mit etwas Umgebung, ohne Pfade auf diesem PC.
fn meldungen(log: &str) -> String {
    let wichtig = |z: &str| z.starts_with('!') || z.contains("Warning") || z.contains("Error") || z.starts_with("Overfull") || z.starts_with("l.") || z.contains(".tex:");
    let mut aus = Vec::new();
    let mut noch = 0;
    for z in log.lines() {
        if wichtig(z) {
            noch = 3;
        }
        if noch > 0 && !z.contains(":/") && !z.contains(":\\") {
            aus.push(z);
        }
        noch = if noch > 0 { noch - 1 } else { 0 };
    }
    aus.truncate(2000);
    if aus.is_empty() { "Keine Fehler.\n".into() } else { aus.join("\n") + "\n" }
}

/// Setzt das Dokument aus der Kopie. Läuft ohne Sperre, weil es Minuten dauern kann. `None`: abgebrochen.
pub fn setzen(tex: &Tex, bau: &Path, haupt: &str, engine: Engine, abbruch: &Abbruch) -> Ergebnis<Option<(Option<Vec<u8>>, String)>> {
    let nicht = |grund: &str| Ok(Some((None, format!("Für Claude nicht gesetzt: {grund} Ein vorhandenes PDF ist älter als der Text.\n"))));
    if engine != Engine::Pdflatex {
        return nicht("Das geht nur mit pdfLaTeX, dieses Projekt nutzt etwas anderes.");
    }
    match abgeschottet::setzen(tex, bau, haupt, abbruch) {
        Ok(r) => Ok(r.map(|(pdf, log)| (pdf, meldungen(&log)))),
        Err(e) => nicht(&e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn aufbau(dateien: &[(&str, &[u8])]) -> (TempDir, Kopie) {
        let t = tempfile::tempdir().unwrap();
        let projekt = t.path().join("Mein Projekt");
        for (p, b) in dateien {
            let ziel = projekt.join(p);
            fs::create_dir_all(ziel.parent().unwrap()).unwrap();
            fs::write(ziel, b).unwrap();
        }
        let k = Kopie::neu(&projekt, &t.path().join("ws"), Merkzettel::default()).unwrap();
        (t, k)
    }
    /// Alles, was in der Kopie liegt, samt Namen.
    fn inhalt(k: &Kopie) -> BTreeMap<String, Vec<u8>> {
        let mut alle = BTreeMap::new();
        alle_dateien(baum(&k.ordner).unwrap(), &mut |e| {
            if e.kinder.is_none() {
                alle.insert(e.pfad.clone(), fs::read(k.ordner.join(&e.pfad)).unwrap());
            }
        });
        alle
    }

    const HAUPT: &[u8] = "\u{feff}\\documentclass{article}\r\n\\author{\\private{Erika Geheim}}\r\n\\input{kapitel/Geheim_eins}\r\nText\r\n".as_bytes();

    #[test]
    fn nichts_privates_in_der_kopie() {
        let (_t, mut k) = aufbau(&[
            ("main.tex", HAUPT),
            ("main.pdf", b"%PDF Erika Geheim"),
            ("main.log", b"Erika Geheim"),
            (".git/config", b"Erika Geheim"),
            (".texwell/main.aux", b"Erika Geheim"),
            (".claude/settings.json", b"Erika Geheim"),
            ("kapitel/Geheim_eins.tex", b"Erika~Geheim"),
            ("bilder/unterschrift geheim.png", b"\x89PNG Erika Geheim"),
            ("scan.pdf", b"%PDF Erika Geheim"),
            ("skizze.svg", b"<svg width='3'>Erika Geheim</svg>"),
            ("alt.docx", b"PK\0Erika Geheim"),
            ("latin.txt", b"Erika Geheim \xfc"),
            ("daten.csv", b"a;Geheim"),
        ]);
        assert!(k.stellen().unwrap());
        let alle = inhalt(&k);
        for (p, b) in &alle {
            assert!(!p.to_lowercase().contains("geheim") && !String::from_utf8_lossy(b).to_lowercase().contains("geheim"), "{p}");
        }
        let namen: Vec<_> = alle.keys().map(String::as_str).collect();
        assert_eq!(namen, ["bilder/unterschrift PrivatAA.png", "daten.csv", "kapitel/PrivatAB_eins.tex", "main.tex", "scan.pdf", "skizze.svg"]);
        let haupt = String::from_utf8(alle["main.tex"].clone()).unwrap();
        assert!(haupt.contains("\\private{PrivatAD}") && haupt.contains("kapitel/PrivatAB_eins"), "{haupt}");
        assert!(!k.stellen().unwrap(), "beim zweiten Mal ist nichts zu tun");
    }

    #[test]
    fn aenderungen_kommen_mit_echten_namen_zurueck() {
        let (_t, mut k) = aufbau(&[("main.tex", HAUPT), ("kapitel/Geheim_eins.tex", b"eins\n"), ("bild.png", b"echt")]);
        k.stellen().unwrap();
        let (kopie, projekt) = (k.ordner.clone(), k.projekt.clone());
        let t = fs::read_to_string(kopie.join("main.tex")).unwrap();
        fs::write(kopie.join("main.tex"), t.replace("Text", "Neuer Text von PrivatAB")).unwrap();
        fs::create_dir_all(kopie.join("anhang")).unwrap();
        fs::write(kopie.join("anhang/PrivatAA_zwei.tex"), "Hallo PrivatAAs").unwrap();
        fs::write(kopie.join("bild.png"), "kaputt").unwrap();
        fs::write(kopie.join(".latexmkrc"), "system(1)").unwrap();
        let g = k.holen().unwrap();
        assert_eq!(g.geschrieben, ["anhang/Geheim_zwei.tex", "main.tex"]);
        assert_eq!(g.abgelehnt, [".latexmkrc", "bild.png"]);
        assert!(!projekt.join(".latexmkrc").exists());
        assert_eq!(fs::read(projekt.join("main.tex")).unwrap(), String::from_utf8(HAUPT.to_vec()).unwrap().replace("Text", "Neuer Text von Erika Geheim").into_bytes(), "BOM und Zeilenenden bleiben");
        assert_eq!(fs::read_to_string(projekt.join("anhang/Geheim_zwei.tex")).unwrap(), "Hallo Geheims");
        assert_eq!(fs::read(projekt.join("bild.png")).unwrap(), b"echt");
        assert_eq!(k.holen().unwrap(), Geholt::default());
    }

    #[test]
    fn eigenes_wird_nie_ueberschrieben() {
        let (_t, mut k) = aufbau(&[("a.tex", b"eins\nzwei\n"), ("b.tex", b"b\n")]);
        k.stellen().unwrap();
        fs::write(k.projekt.join("a.tex"), "EINS\nzwei\n").unwrap();
        fs::write(k.ordner.join("a.tex"), "eins\nZWEI\n").unwrap();
        fs::remove_file(k.projekt.join("b.tex")).unwrap();
        fs::write(k.ordner.join("b.tex"), "bb\n").unwrap();
        fs::write(k.projekt.join("neu.tex"), "von mir").unwrap();
        fs::write(k.ordner.join("neu.tex"), "von Claude").unwrap();
        let g = k.holen().unwrap();
        assert!(g.geschrieben.is_empty());
        let kurz: Vec<_> = g.konflikte.iter().map(|k| (k.pfad.as_str(), k.basis.as_str(), k.meins.as_deref(), k.claudes.as_str())).collect();
        assert_eq!(kurz, [("a.tex", "eins\nzwei\n", Some("EINS\nzwei\n"), "eins\nZWEI\n"), ("b.tex", "b\n", None, "bb\n"), ("neu.tex", "", Some("von mir"), "von Claude")]);
        assert_eq!(fs::read_to_string(k.projekt.join("a.tex")).unwrap(), "EINS\nzwei\n");
        // Was Claude danach schreibt, baut auf seiner vorigen Fassung auf.
        fs::write(k.ordner.join("a.tex"), "eins\nZWEI\ndrei\n").unwrap();
        assert_eq!(k.holen().unwrap().konflikte[0].basis, "eins\nZWEI\n");
    }

    #[test]
    fn freigeben_und_wieder_sperren() {
        let (_t, mut k) = aufbau(&[("bild.png", b"echt"), ("x.docx", b"PK\0"), ("s.svg", b"<svg>Geheim</svg>")]);
        k.stellen().unwrap();
        assert_ne!(inhalt(&k)["bild.png"], b"echt");
        k.zettel.frei = vec!["bild.png".into(), "x.docx".into(), "s.svg".into()];
        k.zettel.begriffe = vec!["Geheim".into()];
        k.stellen().unwrap();
        let alle = inhalt(&k);
        assert_eq!((&alle["bild.png"][..], &alle["x.docx"][..], &alle["s.svg"][..]), (&b"echt"[..], &b"PK\0"[..], &b"<svg>PrivatAA</svg>"[..]));
        k.zettel.frei.clear();
        k.stellen().unwrap();
        assert!(!inhalt(&k).contains_key("x.docx") && inhalt(&k)["bild.png"] != b"echt");
    }

    #[test]
    fn wege_hinaus() {
        for t in ["\\input{C:/Users/x}", "\\includegraphics{../../a}", "\\input{kapitel/../../../x}", "\\def\\p{D:\\x}"] {
            assert!(fuehrt_hinaus(t, 1), "{t}");
        }
        for t in ["\\input{../kapitel/a}", "\\url{https://a.de/b}", "1..2", "a: / b"] {
            assert!(!fuehrt_hinaus(t, 1), "{t}");
        }
    }

    /// Mit echtem LaTeX: Das PDF für Claude zeigt Platzhalter, und gesperrte Bilder brechen nichts ab.
    #[test]
    fn pdf_ohne_namen() {
        let Some(tex) = crate::kompilieren::texlive::finden() else { return };
        let png = ersatz::fuer("png", b"").unwrap();
        let quelle = "\\documentclass{article}\\usepackage{graphicx}\\providecommand{\\private}[1]{#1}\\begin{document}Von \\private{Erika Geheim}, Geheims Werk.\\includegraphics[width=2cm]{a.png}\\includegraphics[width=2cm]{b.jpg}\\includegraphics[width=2cm]{c.pdf}\\end{document}";
        let (_t, mut k) = aufbau(&[("main.tex", quelle.as_bytes()), ("a.png", &png), ("b.jpg", b"x"), ("c.pdf", b"x")]);
        k.stellen().unwrap();
        let (bau, haupt) = k.zum_setzen("main.tex").unwrap();
        let (pdf, log) = setzen(&tex, &bau, &haupt, Engine::Pdflatex, &Abbruch::default()).unwrap().unwrap();
        k.ergebnis(&haupt, Some(pdf.expect(&log)), &log).unwrap();
        let aus = tex.befehl("pdftotext.exe").arg(k.ordner.join("main.pdf")).arg("-").output().unwrap().stdout;
        let aus = String::from_utf8_lossy(&aus).into_owned();
        assert!(aus.contains("Von PrivatAA, PrivatABs") && !aus.contains("Geheim"), "{aus}");
        assert_eq!(k.holen().unwrap(), Geholt::default(), "Ergebnisse gehen nicht zurück");
        k.stellen().unwrap();
        assert!(k.ordner.join("main.pdf").is_file());
    }
}
