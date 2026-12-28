use super::{synctex::*, *};
use std::sync::Arc;

struct Platz {
    _t: tempfile::TempDir,
    p: PathBuf,
}

fn projekt(dateien: &[(&str, &str)]) -> Platz {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("OneDrive - Universität Köln").join("Prüfung Öko ß");
    for (pfad, text) in dateien {
        let d = p.join(pfad);
        fs::create_dir_all(d.parent().unwrap()).unwrap();
        fs::write(d, text).unwrap();
    }
    Platz { _t: t, p }
}

/// Auf Rechnern ohne TeX Live (etwa GitHub) entfallen die echten Läufe.
/// `TEXWELL_TEX` wählt ein bestimmtes TeX Live.
fn tex() -> Option<Tex> {
    let t = std::env::var_os("TEXWELL_TEX").map(|w| Tex { wurzel: w.into() }).or_else(texlive::finden);
    if t.is_none() {
        eprintln!("ÜBERSPRUNGEN: kein TeX Live gefunden");
    }
    t
}

fn auftrag(haupt: &str) -> Auftrag {
    Auftrag { haupt: haupt.into(), engine: Engine::Pdflatex, shell_escape: false, neu: false }
}

fn lauf(tex: &Tex, p: &Path, a: &Auftrag, w: &Werkstatt) -> Resultat {
    uebersetzen(tex, p, a, w, &w.anmelden(), &|_| {}).unwrap()
}

#[test]
fn erkennt_fehlende_pakete_aber_keine_eigenen_kapitel() {
    assert_eq!(fehlende_datei("./main.tex:3: LaTeX Error: File `siunitx.sty' not found.").as_deref(), Some("siunitx.sty"));
    assert_eq!(fehlende_datei("! LaTeX Error: File `tikzlibraryfoo.code.tex' not found.").as_deref(), Some("tikzlibraryfoo.code.tex"));
    assert_eq!(fehlende_datei("./main.tex:3: LaTeX Error: File `kapitel/a.tex' not found."), None);
    assert_eq!(fehlende_datei("./main.tex:3: LaTeX Error: File `bild' not found."), None);
    assert_eq!(fehlende_datei("Package biblatex Info: Data model file 'biblatex-dm.cfg' not found."), None);
    assert_eq!(fehlende_datei("Package biblatex Info: ... file 'biblatex-dm.cfg' not found.\n./a.tex:3: Undefined control sequence."), None);
    let tikz = "./main.tex:4: Package tikz Error: I did not find the tikz library 'cd'. I looked for files named tikzlibrarycd.code.tex and pgflibrarycd.code.tex";
    assert_eq!(fehlende_datei(tikz).as_deref(), Some("tikzlibrarycd.code.tex"));
    assert_eq!(fehlende_datei("! File `a}\\write18{x}.sty' not found"), None);
}

#[test]
fn fortschritt_in_worten() {
    use texlive::fortschritt;
    assert_eq!(fortschritt("Installing [012/125, time/total: 00:10/01:00]: amsfonts [4112k]").as_deref(), Some("Paket 12 von 125: amsfonts"));
    assert_eq!(fortschritt("[ 3/20, 00:01/00:09] install: biber [22k]").as_deref(), Some("Paket 3 von 20: biber"));
    assert_eq!(fortschritt("running mktexlsr [done]"), None);
}

#[test]
fn echter_lauf_mit_umlauten_synctex_und_letztem_guten_pdf() {
    let Some(tex) = tex() else { return };
    let main = "\\documentclass{article}\n\\usepackage[T1]{fontenc}\n\\usepackage[backend=biber]{biblatex}\n\\addbibresource{literatur.bib}\n\\begin{document}\n\\include{Kapitel ü/Einführung}\n\\cite{muster}\n\\printbibliography\n\\end{document}\n";
    let t = projekt(&[
        ("Größe 1.tex", main),
        ("Kapitel ü/Einführung.tex", "\\section{Übung}\nGröße und Öl.\n"),
        ("literatur.bib", "@book{muster, author={Müller, Jörg}, title={Über Öfen}, year=2020, publisher={V}}\n"),
    ]);
    let (w, a) = (Werkstatt::default(), auftrag("Größe 1.tex"));
    let r = lauf(&tex, &t.p, &a, &w);
    assert_eq!(r.art, Art::Gut, "{:?}\n{}", r.hinweis, r.log);
    let orte = Orte::neu(&t.p, &a.haupt).unwrap();
    let gut = fs::read(orte.anzeige("pdf")).unwrap();
    assert!(gut.starts_with(b"%PDF"));
    let sichtbar: Vec<_> = fs::read_dir(&t.p).unwrap().flatten().map(|e| e.file_name()).filter(|n| n != ".texwell").collect();
    assert_eq!(sichtbar.len(), 3, "Hilfsdateien gehören in den Unterordner: {sichtbar:?}");

    let s = zum_pdf(&tex, &t.p, &a.haupt, "Kapitel ü/Einführung.tex", 2).unwrap().expect("Stelle im PDF");
    assert_eq!(s.seite, 1);
    let z = zum_text(&tex, &t.p, &a.haupt, 1, s.x + 35.0, s.y + s.hoehe / 2.0).unwrap().expect("Zeile im Text");
    assert_eq!(z, Zeile { pfad: "Kapitel ü/Einführung.tex".into(), zeile: 2 });

    fs::write(t.p.join("Kapitel ü/Einführung.tex"), "\\section{Übung}\n\\gibtsnicht\n").unwrap();
    let r = lauf(&tex, &t.p, &a, &w);
    assert_eq!(r.art, Art::Fehler);
    assert!(r.log.contains("Einführung.tex:2: Undefined control sequence"), "{}", r.log);
    assert!(r.pdf_trotzdem);
    assert_eq!(fs::read(orte.anzeige("pdf")).unwrap(), gut, "Das letzte gute PDF bleibt");
}

#[test]
fn neuer_lauf_bricht_den_alten_samt_kindern_ab() {
    let Some(tex) = tex() else { return };
    // \loop ohne Ende: Ohne Abbruch liefe das bis zur Obergrenze.
    let t = projekt(&[("main.tex", "\\documentclass{article}\n\\begin{document}\n\\def\\a{\\a}\\a\n\\end{document}\n")]);
    let w = Arc::new(Werkstatt::default());
    let alt = {
        let (w, tex, p) = (w.clone(), tex.clone(), t.p.clone());
        std::thread::spawn(move || lauf(&tex, &p, &auftrag("main.tex"), &w))
    };
    std::thread::sleep(Duration::from_secs(3));
    fs::write(t.p.join("main.tex"), "\\documentclass{article}\n\\begin{document}\nGut\n\\end{document}\n").unwrap();
    let uhr = Instant::now();
    let r = lauf(&tex, &t.p, &auftrag("main.tex"), &w);
    assert_eq!(r.art, Art::Gut, "{}", r.log);
    assert_eq!(alt.join().unwrap().art, Art::Abgebrochen);
    assert!(uhr.elapsed() < Duration::from_secs(25), "{:?}", uhr.elapsed());
}

#[test]
fn projekt_darf_ohne_erlaubnis_nichts_ausfuehren() {
    let Some(tex) = tex() else { return };
    let t = projekt(&[
        ("main.tex", "\\documentclass{article}\n\\begin{document}\nx\\immediate\\write18{echo boese > tex.txt}\n\\end{document}\n"),
        (".latexmkrc", "open(my $f, '>', 'rc.txt'); close $f;\n"),
    ]);
    let w = Werkstatt::default();
    assert_eq!(lauf(&tex, &t.p, &auftrag("main.tex"), &w).art, Art::Gut);
    assert!(!t.p.join("rc.txt").exists() && !t.p.join("tex.txt").exists());
    let erlaubt = Auftrag { shell_escape: true, neu: true, ..auftrag("main.tex") };
    assert_eq!(lauf(&tex, &t.p, &erlaubt, &w).art, Art::Gut);
    assert!(t.p.join("rc.txt").exists() && t.p.join("tex.txt").exists());
}

/// Lädt rund 400 MB. Aufruf: `TEXWELL_ZIEL=<leerer Ordner> cargo test --release einrichten -- --ignored`
#[test]
#[ignore]
fn einrichten_und_paket_nachladen() {
    let ziel = PathBuf::from(std::env::var_os("TEXWELL_ZIEL").expect("TEXWELL_ZIEL fehlt"));
    let uhr = Instant::now();
    let letzte = Mutex::new(String::new());
    texlive::einrichten(&ziel, &|m| *letzte.lock().unwrap() = m).unwrap_or_else(|e| panic!("{e}\nzuletzt: {}", letzte.lock().unwrap()));
    println!("eingerichtet nach {:?}, zuletzt: {}", uhr.elapsed(), letzte.lock().unwrap());
    let tex = Tex { wurzel: ziel };
    for (engine, pakete) in [(Engine::Pdflatex, "siunitx,booktabs"), (Engine::Xelatex, "enumitem,cleveref"), (Engine::Lualatex, "mathtools,microtype")] {
        let text = format!("\\documentclass{{article}}\n\\usepackage[ngerman]{{babel}}\n\\usepackage{{{pakete}}}\n\\usepackage{{csquotes}}\n\\usepackage[backend=biber]{{biblatex}}\n\\addbibresource{{l.bib}}\n\\begin{{document}}\nÖl \\cite{{m}}\n\\printbibliography\n\\end{{document}}\n");
        let t = projekt(&[("main.tex", &text), ("l.bib", "@book{m, author={Müller, Jörg}, title={Über Öfen}, year={2020}}\n")]);
        let w = Werkstatt::default();
        let uhr = Instant::now();
        let r = lauf(&tex, &t.p, &Auftrag { engine, ..auftrag("main.tex") }, &w);
        assert_eq!(r.art, Art::Gut, "{engine:?} {:?}\n{}", r.hinweis, r.log);
        println!("{engine:?} mit nachgeladenen Paketen: {:?}", uhr.elapsed());
    }
    // Ein veralteter Server darf nicht dazu führen, dass Texwell das Paket für erfunden hält.
    let server = ["option", "repository", "https://markov.htwsaar.de/tex-archive/systems/texlive/tlnet"];
    assert!(tex.befehl("tlmgr.bat").args(server).status().unwrap().success());
    let t = projekt(&[("main.tex", "\\documentclass{article}\n\\usepackage{lipsum}\n\\begin{document}x\\end{document}\n")]);
    let r = lauf(&tex, &t.p, &auftrag("main.tex"), &Werkstatt::default());
    assert_eq!(r.art, Art::Gut, "{:?}", r.hinweis);
    // Ein veralteter Paketmanager bricht ab, meldet aber Erfolg. Hier vorgetäuscht über eine alte Versionsnummer.
    let db = tex.wurzel.join("tlpkg/texlive.tlpdb");
    let alt = fs::read_to_string(&db).unwrap();
    let ab = alt.find("\nname texlive.infra\r\n").or_else(|| alt.find("\nname texlive.infra\n")).unwrap();
    let nr = ab + alt[ab..].find("revision ").unwrap() + 9;
    let bis = nr + alt[nr..].find(['\r', '\n']).unwrap();
    fs::write(&db, format!("{}70000{}", &alt[..nr], &alt[bis..])).unwrap();
    let t = projekt(&[("main.tex", "\\documentclass{article}\n\\usepackage{blindtext}\n\\begin{document}x\\end{document}\n")]);
    let meldungen = Mutex::new(Vec::new());
    let w = Werkstatt::default();
    let r = uebersetzen(&tex, &t.p, &auftrag("main.tex"), &w, &w.anmelden(), &|m| meldungen.lock().unwrap().push(m)).unwrap();
    assert_eq!(r.art, Art::Gut, "{:?} {:?}", r.hinweis, meldungen);
    println!("{:?}", meldungen.lock().unwrap());
    let t = projekt(&[("main.tex", "\\documentclass{article}\n\\usepackage{gibtesbestimmtnicht}\n\\begin{document}x\\end{document}\n")]);
    let r = lauf(&tex, &t.p, &auftrag("main.tex"), &Werkstatt::default());
    assert_eq!(r.art, Art::Fehler);
    assert!(r.hinweis.unwrap().contains("gibt es in TeX Live nicht"));
}
