use super::*;

fn projekt() -> (tempfile::TempDir, PathBuf) {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("OneDrive - Universität Köln").join("Prüfung Öko ß");
    fs::create_dir_all(&p).unwrap();
    (t, p)
}

fn ok(g: Gespeichert) -> String {
    match g {
        Gespeichert::Ok { stand } => stand,
        k => panic!("unerwartet: {k:?}"),
    }
}

#[test]
fn speichert_und_liest_mit_umlauten_und_leerzeichen() {
    let (_t, p) = projekt();
    let datei = aufloesen(&p, "Kapitel ü/Einführung und Übersicht.tex").unwrap();
    anlegen(&datei).unwrap();
    let alt = lesen(&datei).unwrap();
    let neu = ok(speichern(&datei, "Größe\n", alt.format, Some(&alt.stand)).unwrap());
    let gelesen = lesen(&datei).unwrap();
    assert_eq!((gelesen.text.as_str(), gelesen.stand), ("Größe\n", neu));
    assert_eq!(fs::read_dir(datei.parent().unwrap()).unwrap().count(), 1, "Zwischendatei blieb liegen");
}

#[test]
fn zeilenenden_und_bom_bleiben_erhalten() {
    let (_t, p) = projekt();
    let datei = p.join("a.tex");
    fs::write(&datei, b"\xEF\xBB\xBFeins\r\nzwei\r\n").unwrap();
    let t = lesen(&datei).unwrap();
    assert_eq!((t.text.as_str(), t.format), ("eins\nzwei\n", Format { crlf: true, bom: true }));
    ok(speichern(&datei, "eins\ndrei\n", t.format, Some(&t.stand)).unwrap());
    assert_eq!(fs::read(&datei).unwrap(), b"\xEF\xBB\xBFeins\r\ndrei\r\n");
}

#[test]
fn ueberschreibt_fremde_aenderungen_nie_still() {
    let (_t, p) = projekt();
    let datei = p.join("a.tex");
    fs::write(&datei, "alt").unwrap();
    let t = lesen(&datei).unwrap();
    fs::write(&datei, "von außen").unwrap();
    let g = speichern(&datei, "meins", t.format, Some(&t.stand)).unwrap();
    assert_eq!(g, Gespeichert::Konflikt { geloescht: false });
    assert_eq!(fs::read_to_string(&datei).unwrap(), "von außen");
    fs::remove_file(&datei).unwrap();
    let g = speichern(&datei, "meins", t.format, Some(&t.stand)).unwrap();
    assert_eq!(g, Gespeichert::Konflikt { geloescht: true });
    ok(speichern(&datei, "meins", t.format, None).unwrap());
    assert_eq!(fs::read_to_string(&datei).unwrap(), "meins");
}

#[test]
fn oeffnet_weder_latin1_noch_binaerdateien() {
    let (_t, p) = projekt();
    fs::write(p.join("alt.tex"), b"Gr\xF6\xDFe").unwrap();
    fs::write(p.join("bild.png"), b"\x89PNG\0\0").unwrap();
    assert!(lesen(&p.join("alt.tex")).unwrap_err().contains("UTF-8"));
    assert!(lesen(&p.join("bild.png")).unwrap_err().contains("Textdatei"));
}

#[test]
fn pfade_bleiben_im_projekt() {
    let (_t, p) = projekt();
    for boese in ["../x", "a/../../x", "/etc/passwd", ""] {
        assert!(aufloesen(&p, boese).is_err(), "{boese}");
    }
    #[cfg(windows)]
    assert!(aufloesen(&p, "C:\\Windows").is_err());
}

#[test]
fn windows_namen() {
    for gut in ["main.tex", "Kapitel ü/a b.tex", ".gitignore", "console.tex"] {
        assert!(name_pruefen(gut).is_ok(), "{gut}");
    }
    for schlecht in ["", "a?.tex", "con", "NUL.tex", "com1.txt", "a.", "a ", "a:b"] {
        assert!(name_pruefen(schlecht).is_err(), "{schlecht}");
    }
}

#[test]
fn umbenennen_ersetzt_nichts() {
    let (_t, p) = projekt();
    fs::write(p.join("a.tex"), "a").unwrap();
    fs::write(p.join("b.tex"), "b").unwrap();
    assert!(verschieben(&p.join("a.tex"), &p.join("b.tex")).is_err());
    verschieben(&p.join("a.tex"), &p.join("A.tex")).unwrap();
    let namen: Vec<_> = baum(&p).unwrap().into_iter().map(|e| e.name).collect();
    assert_eq!(namen, ["A.tex", "b.tex"]);
    fs::create_dir(p.join("o")).unwrap();
    assert!(verschieben(&p.join("o"), &p.join("o/innen")).is_err());
}

#[test]
fn baum_zeigt_ordner_zuerst_und_verbirgt_hilfsdateien() {
    let (_t, p) = projekt();
    for o in ["zz", ".git", ".texwell"] {
        fs::create_dir(p.join(o)).unwrap();
    }
    fs::write(p.join("zz/ä.tex"), "").unwrap();
    fs::write(p.join("a.tex"), "").unwrap();
    let b = baum(&p).unwrap();
    assert_eq!(b.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["zz", "a.tex"]);
    assert_eq!(b[0].kinder.as_ref().unwrap()[0].pfad, "zz/ä.tex");
}

#[test]
fn entwurf_ueberlebt_und_verschwindet() {
    let (t, _p) = projekt();
    let e = Entwurfsordner(t.path().join("entwürfe"));
    e.sichern("C:\\Prüfung", "a.tex", "Text ü").unwrap();
    assert_eq!(e.lesen("C:\\Prüfung", "a.tex").as_deref(), Some("Text ü"));
    assert_eq!(e.lesen("C:\\Prüfung", "b.tex"), None);
    e.loeschen("C:\\Prüfung", "a.tex");
    assert_eq!(e.lesen("C:\\Prüfung", "a.tex"), None);
}

/// Ein kurz gesperrtes Ziel (OneDrive, Virenscanner) darf das Speichern nicht scheitern lassen.
#[cfg(windows)]
#[test]
fn wartet_auf_kurz_gesperrte_dateien() {
    use std::os::windows::fs::OpenOptionsExt;
    let (_t, p) = projekt();
    let datei = p.join("a.tex");
    fs::write(&datei, "alt").unwrap();
    let t = lesen(&datei).unwrap();
    let sperre = fs::OpenOptions::new().read(true).share_mode(1).open(&datei).unwrap();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(300));
        drop(sperre);
    });
    ok(speichern(&datei, "neu", t.format, Some(&t.stand)).unwrap());
    assert_eq!(fs::read_to_string(&datei).unwrap(), "neu");
}

#[test]
fn dupliziert_ohne_etwas_zu_ersetzen() {
    let (_t, p) = projekt();
    let datei = p.join("Skizze ü.svg");
    fs::write(&datei, b"<svg/>\0").unwrap();
    assert_eq!(duplizieren(&datei).unwrap(), "Skizze ü-kopie.svg");
    fs::write(p.join("Skizze ü-kopie.svg"), "eigenes").unwrap();
    assert_eq!(duplizieren(&datei).unwrap(), "Skizze ü-kopie2.svg");
    assert_eq!(fs::read(p.join("Skizze ü-kopie2.svg")).unwrap(), b"<svg/>\0");
    assert_eq!(fs::read(p.join("Skizze ü-kopie.svg")).unwrap(), b"eigenes");
    assert!(duplizieren(&p.join("fehlt.svg")).is_err());
    assert!(!p.join("fehlt-kopie.svg").exists());
}

#[test]
fn exportiert_ausserhalb_nur_pdf_und_svg() {
    let (t, p) = projekt();
    let ort = |n: &str| t.path().join(n).to_string_lossy().into_owned();
    assert_eq!(ausgabe_ort(&p, &ort("Bild ü.PDF")).unwrap(), t.path().join("Bild ü.PDF"));
    assert_eq!(ausgabe_ort(&p, "bilder/a.tex").unwrap(), p.join("bilder/a.tex"));
    assert!(ausgabe_ort(&p, &ort("start.bat")).is_err());
    assert!(ausgabe_ort(&p, "../a.pdf").is_err());
}

#[test]
fn das_pdf_aus_dem_commit_loest_keinen_lauf_aus() {
    let (_halten, p) = projekt();
    for (name, text) in [("arbeit.tex", "x"), ("arbeit.pdf", "1"), ("bild.pdf", "1"), (".texwell/anzeige/arbeit.pdf", "1")] {
        fs::create_dir_all(p.join(name).parent().unwrap()).unwrap();
        fs::write(p.join(name), text).unwrap();
    }
    let alt = fingerabdruck(&p).unwrap();
    fs::write(p.join("arbeit.pdf"), "zwei").unwrap();
    assert_eq!(fingerabdruck(&p).unwrap(), alt);
    fs::write(p.join("bild.pdf"), "zwei").unwrap();
    assert_ne!(fingerabdruck(&p).unwrap(), alt);
}
