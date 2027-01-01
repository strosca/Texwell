//! Das mitgelieferte Projekt „Erste Schritte“. Es sorgt dafür, dass die Startseite nie leer ist.
//! Die Quellen liegen in `vorlagen/anleitung`. Nach einer Änderung dort das PDF neu setzen:
//! `latexmk -norc -pdf -outdir=<Ordner> main.tex`, dann als `main.pdf` neben diese Datei legen.

use crate::{
    dateien::{Ergebnis, fehler},
    vorlagen::neuer_ordner,
};
use std::{
    fs,
    path::{Path, PathBuf},
};

const NAME: &str = "Erste Schritte";
const KENNUNG: &str = r"\title{Erste Schritte mit Texwell}";

macro_rules! datei {
    ($pfad:literal) => {
        ($pfad, include_bytes!(concat!("../../vorlagen/anleitung/", $pfad)))
    };
}

const DATEIEN: &[(&str, &[u8])] = &[
    datei!("main.tex"),
    datei!("kapitel/01_kennenlernen.tex"),
    datei!("kapitel/02_ausprobieren.tex"),
    datei!("kapitel/03_weiter.tex"),
    datei!("bilder/oberflaeche.pdf"),
    // Fertig gesetzt, damit die Vorschau auch ohne LaTeX etwas zeigt.
    (".texwell/anzeige/main.pdf", include_bytes!("main.pdf")),
];

/// Legt die Anleitung im Arbeitsordner an und nennt ihren Pfad. Eine vorhandene bleibt, wie sie ist,
/// auch mit Änderungen des Nutzers. Gehört der Ordner zu etwas anderem, bekommt sie eine Nummer.
pub fn anlegen(arbeitsordner: &Path) -> Ergebnis<PathBuf> {
    for nr in 1..10 {
        let ziel = arbeitsordner.join(if nr == 1 { NAME.into() } else { format!("{NAME} {nr}") });
        if fs::read_to_string(ziel.join("main.tex")).is_ok_and(|t| t.contains(KENNUNG)) {
            return Ok(ziel);
        }
        if ziel.symlink_metadata().is_ok() {
            continue;
        }
        neuer_ordner(&ziel, |b| {
            for (pfad, inhalt) in DATEIEN {
                let datei = b.join(pfad);
                fs::create_dir_all(datei.parent().unwrap_or(b)).and_then(|_| fs::write(&datei, inhalt)).map_err(|e| fehler("Schreiben fehlgeschlagen", e))?;
            }
            Ok(())
        })?;
        return Ok(ziel);
    }
    Err("Für die Anleitung ist kein Name mehr frei.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anlegen_ueberschreibt_nichts() {
        let t = tempfile::tempdir().unwrap();
        let arbeit = t.path().join("Größe ß");
        let eins = anlegen(&arbeit).unwrap();
        assert_eq!(eins, arbeit.join("Erste Schritte"));
        assert!(fs::read(eins.join(".texwell/anzeige/main.pdf")).unwrap().starts_with(b"%PDF"));
        assert_eq!(fs::read_dir(&arbeit).unwrap().count(), 1, "keine Baustelle übrig");

        let geaendert = format!("{KENNUNG} von mir geändert");
        fs::write(eins.join("main.tex"), &geaendert).unwrap();
        assert_eq!(anlegen(&arbeit).unwrap(), eins);
        assert_eq!(fs::read_to_string(eins.join("main.tex")).unwrap(), geaendert);

        fs::write(eins.join("main.tex"), "etwas Eigenes").unwrap();
        assert_eq!(anlegen(&arbeit).unwrap(), arbeit.join("Erste Schritte 2"));
        assert_eq!(fs::read_to_string(eins.join("main.tex")).unwrap(), "etwas Eigenes");
    }
}
