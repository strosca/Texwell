//! Vorlagen: mitgelieferte, eigene und importierte. Daraus entstehen neue Projekte im Arbeitsordner.
//! Dazu ganze Projekte als ZIP-Datei, hinein und hinaus.
//! Eigene Vorlagen sind normale Ordner unter den App-Daten.

use crate::dateien::{Ergebnis, befehle::Offen, fehler, ist_verborgen, name_pruefen, ohne_hilfsdateien};
use serde::Serialize;
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager, State};

type Dateien = &'static [(&'static str, &'static str)];
macro_rules! datei {
    ($ordner:literal, $pfad:literal) => {
        ($pfad, include_str!(concat!("../../vorlagen/", $ordner, "/", $pfad)))
    };
}

const MITGELIEFERT: &[(&str, &str, Dateien)] = &[
    ("Leeres Projekt", "Nur eine main.tex", &[datei!("leer", "main.tex")]),
    (
        "Abschlussarbeit",
        "Titelseite, Kapitel, Literatur mit Biber",
        &[
            datei!("abschlussarbeit", "main.tex"),
            datei!("abschlussarbeit", "vorspann.tex"),
            datei!("abschlussarbeit", "titelseite.tex"),
            datei!("abschlussarbeit", "kapitel/01_einleitung.tex"),
            datei!("abschlussarbeit", "kapitel/02_grundlagen.tex"),
            datei!("abschlussarbeit", "kapitel/03_fazit.tex"),
            datei!("abschlussarbeit", "literatur.bib"),
        ],
    ),
    ("Paper", "Zweispaltig, mit Zusammenfassung", &[datei!("paper", "main.tex"), datei!("paper", "literatur.bib")]),
    ("Uni-Abgabe", "Übungsblatt mit Aufgaben und Mathe", &[datei!("abgabe", "main.tex")]),
];

/// Was LaTeX beim Kompilieren selbst erzeugt, gehört in keine Vorlage.
const HILFSDATEIEN: [&str; 13] =
    ["aux", "log", "out", "toc", "lof", "lot", "fls", "fdb_latexmk", "bcf", "blg", "run.xml", "synctex.gz", "synctex(busy)"];
const MAX_DATEIEN: usize = 20_000;
const MAX_GROESSE: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Serialize, Debug)]
pub struct Vorlage {
    name: String,
    beschreibung: String,
    eigene: bool,
}

fn ballast(name: &str) -> bool {
    ist_verborgen(name) || name == "__MACOSX" || name == ".DS_Store"
}

fn uebergehen(name: &str) -> bool {
    let klein = name.to_lowercase();
    ballast(name) || HILFSDATEIEN.iter().any(|e| klein.ends_with(&format!(".{e}")))
}

fn kopieren(von: &Path, nach: &Path) -> io::Result<()> {
    fs::create_dir_all(nach)?;
    for e in fs::read_dir(von)? {
        let e = e?;
        let (typ, ziel) = (e.file_type()?, nach.join(e.file_name()));
        if uebergehen(&e.file_name().to_string_lossy()) || typ.is_symlink() {
            continue;
        }
        if typ.is_dir() { kopieren(&e.path(), &ziel)? } else { fs::copy(e.path(), ziel).map(drop)? }
    }
    Ok(())
}

/// Entpackt ein ZIP. Liegt alles in einem einzigen Ordner, fällt dieser weg.
fn entpacken(zip: &Path, nach: &Path, weg: fn(&str) -> bool) -> Ergebnis<()> {
    let nicht = |e: &dyn std::fmt::Display| fehler("Die ZIP-Datei ist nicht lesbar", e);
    let mut archiv = zip::ZipArchive::new(fs::File::open(zip).map_err(|e| nicht(&e))?).map_err(|e| nicht(&e))?;
    if archiv.len() > MAX_DATEIEN {
        return Err("Die ZIP-Datei enthält zu viele Dateien.".into());
    }
    let mut dateien = Vec::new();
    for i in 0..archiv.len() {
        let e = archiv.by_index(i).map_err(|e| nicht(&e))?;
        if e.is_dir() || e.is_symlink() {
            continue;
        }
        // `enclosed_name` lehnt Pfade ab, die aus dem Zielordner herausführen.
        let pfad = e.enclosed_name().ok_or("Die ZIP-Datei enthält einen ungültigen Pfad.")?;
        let teile: Vec<String> = pfad.iter().map(|t| t.to_string_lossy().into_owned()).collect();
        if !teile.iter().any(|t| weg(t)) {
            name_pruefen(&teile.join("/"))?;
            dateien.push((i, teile));
        }
    }
    if dateien.is_empty() {
        return Err("Die ZIP-Datei enthält keine Dateien.".into());
    }
    let huelle = usize::from(dateien.iter().all(|(_, t)| t.len() > 1 && t[0] == dateien[0].1[0]));
    let mut rest = MAX_GROESSE;
    for (i, teile) in dateien {
        let ziel = teile[huelle..].iter().fold(nach.to_path_buf(), |p, t| p.join(t));
        fs::create_dir_all(ziel.parent().unwrap_or(nach)).map_err(|e| fehler("Entpacken fehlgeschlagen", e))?;
        // Die Größenangabe im Archiv kann falsch sein, deshalb zählt, was wirklich herauskommt.
        let mut quelle = io::Read::take(archiv.by_index(i).map_err(|e| nicht(&e))?, rest + 1);
        let n = fs::File::create(ziel).and_then(|mut z| io::copy(&mut quelle, &mut z)).map_err(|e| fehler("Entpacken fehlgeschlagen", e))?;
        rest = rest.checked_sub(n).ok_or("Die ZIP-Datei ist entpackt zu groß.")?;
    }
    Ok(())
}

/// Füllt einen neuen Ordner. Er erscheint erst, wenn alles da ist, und überschreibt nie etwas.
pub(crate) fn neuer_ordner(ziel: &Path, fuellen: impl FnOnce(&Path) -> Ergebnis<()>) -> Ergebnis<()> {
    if ziel.symlink_metadata().is_ok() {
        return Err("Diesen Namen gibt es schon.".into());
    }
    let eltern = ziel.parent().ok_or("Ungültiger Ordner.")?;
    let name = ziel.file_name().unwrap_or_default().to_string_lossy();
    let baustelle = eltern.join(format!(".{name}.texwell-{}", std::process::id()));
    let ergebnis = fs::create_dir_all(eltern)
        .and_then(|_| fs::create_dir(&baustelle))
        .map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))
        .and_then(|_| fuellen(&baustelle).and_then(|_| fs::rename(&baustelle, ziel).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))));
    if ergebnis.is_err() {
        let _ = fs::remove_dir_all(&baustelle);
    }
    ergebnis
}

fn uebernehmen(quelle: &Path, ziel: &Path) -> Ergebnis<()> {
    // Sonst würde sich der Ordner beim Kopieren in sich selbst wiederfinden.
    if ziel.starts_with(quelle) {
        return Err("Eine Vorlage kann nicht in sich selbst liegen.".into());
    }
    neuer_ordner(ziel, |b| if quelle.is_dir() { kopieren(quelle, b).map_err(|e| fehler("Kopieren fehlgeschlagen", e)) } else { entpacken(quelle, b, uebergehen) })
}

/// Packt das Projekt ohne Git, Ausgabe und Hilfsdateien. Die ZIP-Datei erscheint erst, wenn sie vollständig ist.
fn packen(projekt: &Path, ziel: &Path) -> Ergebnis<()> {
    if !ziel.is_absolute() || !ziel.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
        return Err("Exportieren geht nur als ZIP-Datei.".into());
    }
    let nicht = |e: &dyn std::fmt::Display| fehler("Die ZIP-Datei ließ sich nicht schreiben", e);
    let zwischen = ziel.with_file_name(format!(".~texwell-{}.zip", std::process::id()));
    let tun = || -> Ergebnis<()> {
        let mut z = zip::ZipWriter::new(io::BufWriter::new(fs::File::create(&zwischen).map_err(|e| nicht(&e))?));
        for pfad in ohne_hilfsdateien(projekt)? {
            let datei = projekt.join(&pfad);
            // Liegt der Export im Projekt, gehört der vorige nicht in den neuen.
            if datei == ziel {
                continue;
            }
            let mut quelle = fs::File::open(&datei).map_err(|e| fehler(&format!("„{pfad}“ ist nicht lesbar"), e))?;
            let gross = quelle.metadata().is_ok_and(|m| m.len() >= u32::MAX as u64);
            z.start_file(&pfad, zip::write::SimpleFileOptions::default().large_file(gross)).map_err(|e| nicht(&e))?;
            io::copy(&mut quelle, &mut z).map_err(|e| nicht(&e))?;
        }
        z.finish().map_err(|e| nicht(&e))?.into_inner().map_err(|e| nicht(&e))?.sync_all().map_err(|e| nicht(&e))?;
        fs::rename(&zwischen, ziel).map_err(|e| nicht(&e))
    };
    let ergebnis = tun();
    if ergebnis.is_err() {
        let _ = fs::remove_file(&zwischen);
    }
    ergebnis
}

pub(crate) fn einfacher_name(name: &str) -> Ergebnis<&str> {
    let name = name.trim();
    if name.contains('/') || name.starts_with('.') {
        return Err("Der Name darf keinen Schrägstrich enthalten und nicht mit einem Punkt beginnen.".into());
    }
    name_pruefen(name).map(|_| name)
}

fn anlegen(eigene: &Path, ordner: &Path, name: &str, vorlage: &str, ist_eigene: bool) -> Ergebnis<PathBuf> {
    let ziel = ordner.join(einfacher_name(name)?);
    if ist_eigene {
        let quelle = eigene.join(einfacher_name(vorlage)?);
        if !quelle.is_dir() {
            return Err("Diese Vorlage gibt es nicht mehr.".into());
        }
        uebernehmen(&quelle, &ziel)?;
    } else {
        let (_, _, dateien) = MITGELIEFERT.iter().find(|v| v.0 == vorlage).ok_or("Diese Vorlage gibt es nicht.")?;
        neuer_ordner(&ziel, |b| {
            for (pfad, text) in *dateien {
                let datei = b.join(pfad);
                fs::create_dir_all(datei.parent().unwrap_or(b)).and_then(|_| fs::write(&datei, text)).map_err(|e| fehler("Schreiben fehlgeschlagen", e))?;
            }
            Ok(())
        })?;
    }
    Ok(ziel)
}

fn auflisten(eigene: &Path) -> Vec<Vorlage> {
    let mut namen: Vec<String> = fs::read_dir(eigene)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| !n.starts_with('.'))
        .collect();
    namen.sort_by_key(|n| n.to_lowercase());
    let mitgeliefert = MITGELIEFERT.iter().map(|(n, b, _)| Vorlage { name: n.to_string(), beschreibung: b.to_string(), eigene: false });
    mitgeliefert.chain(namen.into_iter().map(|name| Vorlage { name, beschreibung: "Eigene Vorlage".into(), eigene: true })).collect()
}

fn ordner(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_data_dir().map(|o| o.join("vorlagen")).map_err(|e| fehler("Kein Datenordner", e))
}

#[tauri::command(async)]
pub fn vorlagen_lesen(app: AppHandle) -> Ergebnis<Vec<Vorlage>> {
    Ok(auflisten(&ordner(&app)?))
}

/// Merkt sich das offene Projekt als Vorlage.
#[tauri::command(async)]
pub fn vorlage_speichern(app: AppHandle, offen: State<Offen>, projekt: String, name: String) -> Ergebnis<()> {
    uebernehmen(&offen.projekt(&projekt)?, &ordner(&app)?.join(einfacher_name(&name)?))
}

/// Übernimmt einen Ordner oder eine ZIP-Datei als Vorlage.
#[tauri::command(async)]
pub fn vorlage_importieren(app: AppHandle, quelle: String, name: String) -> Ergebnis<()> {
    uebernehmen(Path::new(&quelle), &ordner(&app)?.join(einfacher_name(&name)?))
}

#[tauri::command(async)]
pub fn vorlage_loeschen(app: AppHandle, name: String) -> Ergebnis<()> {
    trash::delete(ordner(&app)?.join(einfacher_name(&name)?)).map_err(|e| fehler("Löschen fehlgeschlagen", e))
}

/// Legt ein Projekt im Arbeitsordner an und nennt seinen Pfad.
#[tauri::command(async)]
pub fn projekt_anlegen(app: AppHandle, arbeitsordner: String, name: String, vorlage: String, eigene: bool) -> Ergebnis<String> {
    anlegen(&ordner(&app)?, Path::new(&arbeitsordner), &name, &vorlage, eigene).map(|p| p.to_string_lossy().into_owned())
}

/// Macht aus einer ZIP-Datei, etwa einem Export aus Overleaf, ein Projekt im Arbeitsordner und nennt seinen Pfad.
#[tauri::command(async)]
pub fn projekt_importieren(arbeitsordner: String, name: String, quelle: String) -> Ergebnis<String> {
    let ziel = Path::new(&arbeitsordner).join(einfacher_name(&name)?);
    // Hier bleibt alles drin, auch eine `messung.log`.
    neuer_ordner(&ziel, |b| entpacken(Path::new(&quelle), b, ballast))?;
    Ok(ziel.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn projekt_exportieren(offen: State<Offen>, projekt: String, ziel: String) -> Ergebnis<()> {
    packen(&offen.projekt(&projekt)?, Path::new(&ziel))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn schreiben(datei: &Path, text: &str) {
        fs::create_dir_all(datei.parent().unwrap()).unwrap();
        fs::write(datei, text).unwrap();
    }

    #[test]
    fn projekt_wird_vorlage_wird_projekt() {
        let t = tempfile::tempdir().unwrap();
        let (projekt, eigene, arbeit) = (t.path().join("Größe ß"), t.path().join("vorlagen"), t.path().join("Mein Ordner"));
        schreiben(&projekt.join("main.tex"), "Text");
        schreiben(&projekt.join("Kapitel ü/a.tex"), "A");
        for weg in [".git/config", ".texwell/anzeige/main.pdf", "main.aux", "main.synctex.gz"] {
            schreiben(&projekt.join(weg), "x");
        }
        uebernehmen(&projekt, &eigene.join("Meine")).unwrap();
        assert_eq!(auflisten(&eigene).iter().filter(|v| v.eigene).map(|v| v.name.as_str()).collect::<Vec<_>>(), ["Meine"]);

        let neu = anlegen(&eigene, &arbeit, "Neue Arbeit", "Meine", true).unwrap();
        assert_eq!(fs::read_to_string(neu.join("Kapitel ü/a.tex")).unwrap(), "A");
        assert_eq!(fs::read_dir(&neu).unwrap().count(), 2, "ohne Git, Hilfsdateien und Ausgabe");
        assert_eq!(fs::read_dir(&arbeit).unwrap().count(), 1, "keine Baustelle übrig");

        // Vorhandenes bleibt unberührt.
        schreiben(&neu.join("main.tex"), "geändert");
        assert!(anlegen(&eigene, &arbeit, "Neue Arbeit", "Meine", true).is_err());
        assert_eq!(fs::read_to_string(neu.join("main.tex")).unwrap(), "geändert");
        for schlecht in ["", "..", "a/b", "CON", "a:b", ".versteckt"] {
            assert!(anlegen(&eigene, &arbeit, schlecht, "Meine", true).is_err(), "{schlecht}");
        }
        assert!(uebernehmen(&projekt, &projekt.join("drin")).is_err());
    }

    #[test]
    fn projekt_als_zip_hinaus_und_wieder_hinein() {
        let t = tempfile::tempdir().unwrap();
        let (projekt, ziel, arbeit) = (t.path().join("Größe ß"), t.path().join("Größe ß/Abgabe ü.zip"), t.path().join("Arbeit"));
        for (pfad, text) in [("main.tex", "Text"), ("Kapitel ü/a.tex", "A"), ("messung.log", "1 2"), ("main.log", "x"), (".git/config", "x"), (".texwell/main.pdf", "x")] {
            schreiben(&projekt.join(pfad), text);
        }
        packen(&projekt, &ziel).unwrap();
        // Ein zweiter Export ersetzt den ersten und packt ihn nicht mit ein.
        packen(&projekt, &ziel).unwrap();
        let neu = projekt_importieren(arbeit.to_string_lossy().into(), "Zurück".into(), ziel.to_string_lossy().into()).unwrap();
        let mut da = Vec::new();
        crate::dateien::alle_dateien(crate::dateien::baum(Path::new(&neu)).unwrap(), &mut |e| if e.kinder.is_none() { da.push(e.pfad.clone()) });
        assert_eq!(da, ["Kapitel ü/a.tex", "main.tex", "messung.log"]);
        assert_eq!(fs::read_to_string(Path::new(&neu).join("messung.log")).unwrap(), "1 2");
        assert!(packen(&projekt, Path::new("main.zip")).is_err() && packen(&projekt, &t.path().join("a.exe")).is_err());
        assert!(projekt_importieren(arbeit.to_string_lossy().into(), "Zurück".into(), ziel.to_string_lossy().into()).is_err());
    }

    #[test]
    fn zip_mit_huelle_und_boesem_pfad() {
        let t = tempfile::tempdir().unwrap();
        let packen = |name: &str, dateien: &[(&str, &str)]| {
            let datei = t.path().join(name);
            let mut z = zip::ZipWriter::new(fs::File::create(&datei).unwrap());
            for (pfad, text) in dateien {
                z.start_file(*pfad, zip::write::SimpleFileOptions::default()).unwrap();
                z.write_all(text.as_bytes()).unwrap();
            }
            z.finish().unwrap();
            datei
        };
        let gut = packen("gut.zip", &[("Arbeit ü/main.tex", "M"), ("Arbeit ü/bilder/a.txt", "B"), ("__MACOSX/x", "x")]);
        uebernehmen(&gut, &t.path().join("gut")).unwrap();
        assert_eq!(fs::read_to_string(t.path().join("gut/bilder/a.txt")).unwrap(), "B");
        assert_eq!(fs::read_dir(t.path().join("gut")).unwrap().count(), 2);

        let boese = packen("boese.zip", &[("main.tex", "M"), ("../../raus.txt", "x")]);
        assert!(uebernehmen(&boese, &t.path().join("tief/boese")).is_err());
        assert!(!t.path().join("raus.txt").exists() && !t.path().join("tief/boese").exists());
        assert!(uebernehmen(&t.path().join("fehlt.zip"), &t.path().join("nichts")).is_err());
    }
}
