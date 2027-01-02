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
    Auftrag { haupt: haupt.into(), engine: Engine::Pdflatex, shell_escape: false, neu: false, merken: true }
}

fn lauf(tex: &Tex, p: &Path, a: &Auftrag, w: &Werkstatt) -> Resultat {
    uebersetzen(tex, p, a, w, &w.anmelden(), &Melder { schritt: &|_| {}, anteil: &|_| {}, zwischenstand: &|| {} }).unwrap()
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

    let s = zum_pdf(&tex, &t.p, &a.haupt, "Kapitel ü/Einführung.tex", 2, false).unwrap().expect("Stelle im PDF");
    assert_eq!(s.seite, 1);
    let z = zum_text(&tex, &t.p, &a.haupt, 1, s.x + 35.0, s.y + s.hoehe / 2.0).unwrap().expect("Zeile im Text");
    assert_eq!(z, Zeile { pfad: "Kapitel ü/Einführung.tex".into(), zeile: 2 });

    fs::write(t.p.join("Kapitel ü/Einführung.tex"), "\\section{Übung}\n\\begin{gibtsnicht}\n").unwrap();
    let r = lauf(&tex, &t.p, &a, &w);
    assert_eq!(r.art, Art::Fehler);
    assert!(r.log.contains("Einführung.tex:2: LaTeX Error: Environment gibtsnicht undefined"), "{}", r.log);
    assert!(r.pdf_trotzdem);
    assert_eq!(fs::read(orte.anzeige("pdf")).unwrap(), gut, "Das letzte gute PDF bleibt");
}

/// Über Kleinigkeiten kommt LaTeX hinweg. Dann ist das neue PDF zu sehen, mit richtigen Verweisen,
/// und das nächste Tippen bleibt schnell. Ein blankes & in einer Quelle ist gar kein Fehler mehr.
#[test]
fn kleine_fehler_halten_das_pdf_nicht_auf() {
    let Some(tex) = tex() else { return };
    let faelle = [("\\usepackage[backend=biber]{biblatex}\n\\addbibresource{b.bib}", "\\printbibliography"), ("", "\\bibliographystyle{plain}\\bibliography{b}")];
    std::thread::scope(|s| {
        for (kopf, ende) in faelle {
            let tex = &tex;
            s.spawn(move || {
                let main = |text: &str| format!("\\documentclass{{article}}\n{kopf}\n\\begin{{document}}\n\\section{{Eins}}\\label{{s}}\n{text} \\ref{{s}} \\cite{{a}}\n{ende}\n\\end{{document}}\n");
                let t = projekt(&[("Größe 1.tex", &main("Hallo \\gibtsnicht")), ("b.bib", "@book{a, author={Eva Muster}, title={Bau & Boden}, year=2020, publisher={Wiley & Sons}}\n")]);
                let (w, a) = (Werkstatt::default(), auftrag("Größe 1.tex"));
                let fehler = |r: &Resultat| r.log.lines().filter(|z| z.contains(".tex:") && z.contains(": ")).map(str::to_owned).collect::<Vec<_>>();
                let r = lauf(tex, &t.p, &a, &w);
                assert_eq!(r.art, Art::Gut, "{:?}\n{}", r.hinweis, r.log);
                assert_eq!(fehler(&r), [format!("./Größe 1.tex:{}: Undefined control sequence.", 5 + kopf.matches('\n').count())]);
                assert!(!r.log.contains("There were undefined references") && !r.log.contains("Citation"), "Verweise sind aufgelöst: {}", r.log);
                assert!(Orte::neu(&t.p, &a.haupt).unwrap().anzeige("pdf").is_file());

                // Der gespeicherte Vorspann gilt trotz des Fehlers als bewährt.
                vorarbeiten(tex, &t.p, &a, &w).unwrap();
                fs::write(t.p.join("Größe 1.tex"), main("Welt \\gibtsnicht")).unwrap();
                assert_eq!(lauf(tex, &t.p, &a, &w).art, Art::Gut);
                fs::write(t.p.join("Größe 1.tex"), main("Neu \\gibtsnicht")).unwrap();
                let r = lauf(tex, &t.p, &a, &w);
                assert_eq!((r.art, fehler(&r).len()), (Art::Gut, 1), "{}", r.log);
                assert!(r.log.contains(".texwell/vorspann/start.tex"), "{}", r.log);

                fs::write(t.p.join("Größe 1.tex"), main("Behoben")).unwrap();
                let r = lauf(tex, &t.p, &a, &w);
                assert_eq!((r.art, fehler(&r).len()), (Art::Gut, 0), "{}", r.log);
            });
        }
    });
}

/// Texwell wurde mitten im Lauf beendet: Eine Hilfsdatei ist halb, und latexmk hat sich den Fehler gemerkt.
#[test]
fn halbe_hilfsdateien_nach_einem_neustart() {
    let Some(tex) = tex() else { return };
    let t = projekt(&[
        ("main.tex", "\\documentclass{article}\n\\usepackage[backend=biber]{biblatex}\n\\addbibresource{b.bib}\n\\begin{document}\n\\cite{a}\\printbibliography\n\\end{document}\n"),
        ("b.bib", "@book{a, author={Eva Muster}, title={Bau}, year=2020}\n"),
    ]);
    let a = auftrag("main.tex");
    assert_eq!(lauf(&tex, &t.p, &a, &Werkstatt::default()).art, Art::Gut);
    let bcf = t.p.join(".texwell/main.bcf");
    let ganz = fs::read(&bcf).unwrap();
    fs::write(&bcf, &ganz[..ganz.len() / 2]).unwrap();
    let mut befehl = tex.befehl("latexmk.exe");
    befehl.current_dir(&t.p).args(["-norc", "-pdf", "-outdir=.texwell", "-auxdir=.texwell", "-interaction=nonstopmode", "main.tex"]);
    assert!(!befehl.output().unwrap().status.success(), "Der Fehler soll gemerkt sein");
    let r = lauf(&tex, &t.p, &a, &Werkstatt::default());
    assert_eq!(r.art, Art::Gut, "{}\n{}", r.log, r.literatur);
}

/// Wie bei vielen Projekten von Overleaf: Die Hauptdatei liegt im Unterordner, ihre Pfade zählen
/// teils ab dem Projektordner, teils ab ihrem eigenen.
#[test]
fn hauptdatei_im_unterordner_mit_pfaden_ab_projektordner() {
    let Some(tex) = tex() else { return };
    // BibTeX verträgt bei \include keine Leerzeichen im Pfad.
    for (paket, dazu, ende) in [("[backend=biber]{biblatex}\n\\addbibresource{Arbeit ü/a.bib}\n\\addbibresource{b.bib}", "include", "\\printbibliography"), ("{cite}", "input", "\\bibliographystyle{plain}\\bibliography{oben,b}")] {
        let buch = |s: &str| format!("@book{{{s}, author={{Muster, Eva}}, title={{Titel {s}}}, year=2020, publisher={{V}}}}\n");
        let bild = |f: &str| format!("\\begin{{tikzpicture}}\n\\zeichnen{{{f}}}\n\\end{{tikzpicture}}\n");
        let kapitel = |f: &str| format!("\\section{{Eins}}\nHallo\\cite{{a}}\n\n{}", bild(f));
        let t = projekt(&[
            ("Arbeit ü/main.tex", &format!("\\documentclass{{article}}\n\\input{{Arbeit ü/vorspann}}\n\\usepackage{paket}\n\\begin{{document}}\n\\{dazu}{{Arbeit ü/Kapitel 1/eins}}\n\\input{{Kapitel 1/zwei}}\n{ende}\n\\end{{document}}\n")),
            ("Arbeit ü/vorspann.tex", "\\usepackage[T1]{fontenc}\n\\usepackage{tikz}\n\\newcommand{\\zeichnen}[1]{\\wlog{GEZEICHNET}\\draw[#1] (0,0) circle (1);}\n"),
            ("Arbeit ü/Kapitel 1/eins.tex", &kapitel("red")),
            ("Arbeit ü/Kapitel 1/zwei.tex", "Welt\\cite{b}\n"),
            ("Arbeit ü/a.bib", &buch("a")),
            ("oben.bib", &buch("a")),
            ("Arbeit ü/b.bib", &buch("b")),
        ]);
        let (w, a) = (Werkstatt::default(), auftrag("Arbeit ü/main.tex"));
        let r = lauf(&tex, &t.p, &a, &w);
        assert_eq!(r.art, Art::Gut, "{:?}\n{}\n{}", r.hinweis, r.log, r.literatur);
        assert!(!r.log.contains("undefined"), "{}\n{}", r.log, r.literatur);

        let s = zum_pdf(&tex, &t.p, &a.haupt, "Arbeit ü/Kapitel 1/eins.tex", 2, false).unwrap().expect("Stelle im PDF");
        let z = zum_text(&tex, &t.p, &a.haupt, s.seite, s.x + 20.0, s.y + s.hoehe / 2.0).unwrap().expect("Zeile im Text");
        assert_eq!(z.pfad, "Arbeit ü/Kapitel 1/eins.tex");

        // Vorspann und Diagramme lassen sich auch hier wiederverwenden, und eine Änderung zählt.
        vorarbeiten(&tex, &t.p, &a, &w).unwrap();
        let zeichnet = |r: &Resultat| r.log.lines().filter(|z| z.contains("GEZEICHNET")).count();
        fs::write(t.p.join("Arbeit ü/Kapitel 1/zwei.tex"), "Neu\\cite{b}\n").unwrap();
        let r = lauf(&tex, &t.p, &a, &w);
        assert_eq!((r.art, zeichnet(&r)), (Art::Gut, 0), "{}", r.log);
        fs::write(t.p.join("Arbeit ü/Kapitel 1/eins.tex"), kapitel("blue")).unwrap();
        let r = lauf(&tex, &t.p, &a, &w);
        assert_eq!((r.art, zeichnet(&r)), (Art::Gut, 1), "{}", r.log);
    }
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

/// Ob ein Diagramm neu gezeichnet wurde, verrät eine Zeile im Log.
#[test]
fn diagramme_werden_einmal_gezeichnet() {
    let Some(tex) = tex() else { return };
    std::thread::scope(|s| {
        for engine in [Engine::Pdflatex, Engine::Xelatex, Engine::Lualatex] {
            let tex = &tex;
            s.spawn(move || diagramme_mit(tex, engine));
        }
    });
}

fn diagramme_mit(tex: &Tex, engine: Engine) {
    let nur = |farbe: &str| format!("\\begin{{tikzpicture}}\n\\zeichnen{{{farbe}}}\n\\end{{tikzpicture}}%\n");
    let bild = |farbe: &str| format!("\\begin{{figure}}[h]\n{}\\caption{{Größe}}\n\\end{{figure}}\n", nur(farbe));
    let kopf = "\\documentclass{article}\n\\usepackage{tikz}\n\\newcommand{\\zeichnen}[1]{\\wlog{GEZEICHNET #1}\\fill[#1] (0,0) rectangle (2,1);\\node {\\tikzpicture\\draw (0,0)--(1,0);\\endtikzpicture};\\node at (1,-1) {Text};}\n\\begin{document}\n";
    let haupt = |mehr: &str| format!("{kopf}{mehr}\\input{{Kapitel ü/eins}}\n\\include{{Kapitel ü/zwei}}\n{}\\end{{document}}\n", bild("green"));
    let eins = format!("{}\\begin{{itemize}}\\item\n{}\\end{{itemize}}\n", bild("red"), nur("blue"));
    let t = projekt(&[("Größe 1.tex", &haupt("")), ("Kapitel ü/eins.tex", &eins), ("Kapitel ü/zwei.tex", &format!("\n{}", bild("black")))]);
    let (w, a) = (Werkstatt::default(), Auftrag { engine, ..auftrag("Größe 1.tex") });
    let gezeichnet = |a: &Auftrag| {
        let r = lauf(tex, &t.p, a, &w);
        assert_eq!(r.art, Art::Gut, "{engine:?} {:?}\n{}", r.hinweis, r.log);
        let mut n: Vec<_> = r.log.lines().filter_map(|z| z.strip_prefix("GEZEICHNET ")).map(str::to_owned).collect();
        n.sort();
        n
    };
    let nichts: Vec<String> = vec![];
    assert_eq!(gezeichnet(&a), nichts, "{engine:?}: vier neue nimmt Texwell sofort auf");
    fs::write(t.p.join("Größe 1.tex"), haupt("Mehr Text.\n\n")).unwrap();
    assert_eq!(gezeichnet(&a), nichts, "{engine:?}: Text geändert");
    fs::write(t.p.join("Kapitel ü/eins.tex"), eins.replace("red", "orange")).unwrap();
    assert_eq!(gezeichnet(&a), ["orange"], "{engine:?}: nur das geänderte");
    let sichtbar = fs::read(Orte::neu(&t.p, &a.haupt).unwrap().hilfs("pdf")).unwrap();
    vorarbeiten(tex, &t.p, &a, &w).unwrap();
    assert_eq!(fs::read(Orte::neu(&t.p, &a.haupt).unwrap().hilfs("pdf")).unwrap(), sichtbar, "{engine:?}: nebenher bleibt das PDF unberührt");
    assert!(!t.p.join(".texwell/gemerkt/bau").exists());
    fs::write(t.p.join("Größe 1.tex"), haupt("Noch mehr.\n\n")).unwrap();
    assert_eq!(gezeichnet(&a), nichts, "{engine:?}: das geänderte ist jetzt gemerkt");
    fs::write(t.p.join("Kapitel ü/eins.tex"), eins.replace("red", "orange").replace("\\zeichnen", "      \\zeichnen")).unwrap();
    assert_eq!(gezeichnet(&a), nichts, "{engine:?}: nur eingerückt");
    fs::write(t.p.join("Größe 1.tex"), haupt("\\small\n")).unwrap();
    // Abbildungen setzen die Schriftgröße zurück, das Diagramm in der Liste nicht.
    assert_eq!(gezeichnet(&a), ["blue"], "{engine:?}: andere Schriftgröße passt nicht zum gemerkten");
    assert_eq!(gezeichnet(&Auftrag { merken: false, neu: true, ..a.clone() }).len(), 4, "{engine:?}: abgeschaltet");
}

/// Mit gespeichertem Vorspann muss dasselbe herauskommen, und Änderungen daran müssen ankommen.
#[test]
fn vorspann_wird_wiederverwendet() {
    let Some(tex) = tex() else { return };
    let haupt = |vorn: &str, text: &str| format!("\\documentclass{{article}}\n\\usepackage[T1]{{fontenc}}\n\\usepackage[ngerman]{{babel}}\n\\input{{Kapitel ü/vorn}}\n{vorn}\\usepackage[backend=biber]{{biblatex}}\n\\addbibresource{{l.bib}}\n\\begin{{document}}\n\\wert\n\n{text}\n\\include{{Kapitel ü/a}}\n\\cite{{m}}\\printbibliography\n\\end{{document}}\n");
    let t = projekt(&[
        ("Größe 1.tex", &haupt("", "Eins")),
        ("Kapitel ü/vorn.tex", "\\newcommand{\\wert}{Alt}\n"),
        ("Kapitel ü/a.tex", "\\section{Übung}\\label{a}\nSiehe \\ref{a}.\n"),
        ("l.bib", "@book{m, author={Müller, Jörg}, title={Über Öfen}, year={2020}}\n"),
    ]);
    let (w, a) = (Werkstatt::default(), auftrag("Größe 1.tex"));
    let orte = Orte::neu(&t.p, &a.haupt).unwrap();
    let los = || {
        let r = lauf(&tex, &t.p, &a, &w);
        let lesbar = tex.befehl("pdftotext.exe").args(["-enc", "UTF-8"]).arg(orte.anzeige("pdf")).arg("-").output().unwrap().stdout;
        (r, String::from_utf8_lossy(&lesbar).into_owned())
    };
    let schnell = |r: &Resultat| r.log.contains(".texwell/vorspann/start.tex");
    let gut = |(r, text): (Resultat, String), mit: bool, enthaelt: &str| {
        assert_eq!(r.art, Art::Gut, "{enthaelt}: {}", r.log);
        assert_eq!(schnell(&r), mit, "{enthaelt}: {}", r.log.lines().next().unwrap());
        assert!(text.contains(enthaelt), "{enthaelt}: {text}");
        assert!(text.contains("Über Öfen") && text.contains("Siehe 1."), "{text}");
    };
    gut(los(), false, "Eins");
    vorarbeiten(&tex, &t.p, &a, &w).unwrap();
    fs::write(t.p.join("Größe 1.tex"), haupt("", "Anders")).unwrap();
    gut(los(), true, "Anders");
    // Jetzt nur Text: ein Durchgang ohne latexmk.
    let notiz = fs::read(orte.hilfs("fdb_latexmk")).unwrap();
    fs::write(t.p.join("Größe 1.tex"), haupt("", "Zwei")).unwrap();
    gut(los(), true, "Zwei");
    assert_eq!(fs::read(orte.hilfs("fdb_latexmk")).unwrap(), notiz, "ohne latexmk");
    let s = zum_pdf(&tex, &t.p, &a.haupt, "Kapitel ü/a.tex", 2, false).unwrap().expect("Stelle im PDF");
    assert_eq!(zum_text(&tex, &t.p, &a.haupt, s.seite, s.x + 35.0, s.y + s.hoehe / 2.0).unwrap(), Some(Zeile { pfad: "Kapitel ü/a.tex".into(), zeile: 2 }));
    // Neue Verweise und neue Literatur brauchen mehr als einen Durchgang.
    fs::write(t.p.join("Größe 1.tex"), haupt("", "\\section{Neu}Drei \\ref{a}!")).unwrap();
    let (r, text) = los();
    assert!(r.art == Art::Gut && text.contains("Drei 2!") && text.contains("Siehe 2."), "{text}");
    fs::write(t.p.join("l.bib"), "@book{m, author={Müller, Jörg}, title={Kalte Kamine}, year={2020}}\n").unwrap();
    assert!(los().1.contains("Kalte Kamine"));
    fs::write(t.p.join("l.bib"), "@book{m, author={Müller, Jörg}, title={Über Öfen}, year={2020}}\n").unwrap();
    fs::write(t.p.join("Größe 1.tex"), haupt("", "Vier")).unwrap();
    gut(los(), true, "Vier");
    // Fehler im Text nennen weiter Datei und Zeile.
    fs::write(t.p.join("Kapitel ü/a.tex"), "\\section{Übung}\\label{a}\nSiehe \\ref{a}.\n\\gibtsnicht\n").unwrap();
    let (r, _) = los();
    assert!(r.art == Art::Gut && schnell(&r) && r.log.contains("a.tex:3: Undefined control sequence"), "{}", r.log);
    fs::write(t.p.join("Kapitel ü/a.tex"), "\\section{Übung}\\label{a}\nSiehe \\ref{a}.\n").unwrap();
    // Eine Datei des Vorspanns ändert sich: Das alte Format gilt sofort nicht mehr.
    fs::write(t.p.join("Kapitel ü/vorn.tex"), "\\newcommand{\\wert}{Ganz neu}\n").unwrap();
    gut(los(), false, "Ganz neu");
    vorarbeiten(&tex, &t.p, &a, &w).unwrap();
    fs::write(t.p.join("Größe 1.tex"), haupt("", "Fünf")).unwrap();
    gut(los(), true, "Ganz neu");
    // Eine Farbe im Vorspann kann ein Format nicht behalten.
    fs::write(t.p.join("Größe 1.tex"), haupt("\\usepackage{xcolor}\\color{blue}\n", "Blau")).unwrap();
    gut(los(), false, "Blau");
    vorarbeiten(&tex, &t.p, &a, &w).unwrap();
    gut(los(), false, "Blau");
}

/// Misst an der Kopie eines echten Projekts. Aufruf: `TEXWELL_KOPIE=<Ordner> TEXWELL_HAUPT=main.tex
/// TEXWELL_KAPITEL=kapitel/1.tex cargo test --release dauer -- --ignored --nocapture`. Verändert die Kopie!
#[test]
#[ignore]
fn dauer_mit_vielen_diagrammen() {
    let lies = |n: &str| std::env::var(n).unwrap_or_else(|_| panic!("{n} fehlt"));
    let (p, haupt, kapitel) = (PathBuf::from(lies("TEXWELL_KOPIE")), lies("TEXWELL_HAUPT"), lies("TEXWELL_KAPITEL"));
    let Some(tex) = tex() else { return };
    let w = Werkstatt::default();
    let datei = p.join(kapitel);
    let text = fs::read_to_string(&datei).unwrap();
    let zuerst = text.find("\n\n").unwrap();
    for (name, neu) in [("erster Lauf", text.clone()), ("noch mal ein Wort", format!("{} Wort{}", &text[..zuerst], &text[zuerst..])), ("und noch eins", format!("{} Worte{}", &text[..zuerst], &text[zuerst..])), ("wie am Anfang", text.clone()), ("ein Wort geändert", format!("{} Wort{}", &text[..zuerst], &text[zuerst..])), ("Diagramm geändert", text.replacen("\\end{tikzpicture}", "\\draw (0,0) circle (1pt);\n\\end{tikzpicture}", 1)), ("danach wieder Text", format!("{} Wort{}", &text[..zuerst], &text[zuerst..]).replacen("\\end{tikzpicture}", "\\draw (0,0) circle (1pt);\n\\end{tikzpicture}", 1))] {
        fs::write(&datei, neu).unwrap();
        let uhr = Instant::now();
        let zuerst_da = Mutex::new(None);
        let r = uebersetzen(&tex, &p, &auftrag(&haupt), &w, &w.anmelden(), &Melder { schritt: &|m| println!("  {:?} {m}", uhr.elapsed()), anteil: &|_| {}, zwischenstand: &|| { zuerst_da.lock().unwrap().get_or_insert(uhr.elapsed()); } }).unwrap();
        println!("{name}: {:?} nach {:?}, erstes PDF nach {:?}", r.art, uhr.elapsed(), zuerst_da.lock().unwrap());
        let uhr = Instant::now();
        vorarbeiten(&tex, &p, &auftrag(&haupt), &w).unwrap();
        println!("  nebenher: {:?}", uhr.elapsed());
    }
    // Ein Commit legt das PDF neu ab, und jede Zeile ist anders eingerückt: Kein Diagramm darf neu entstehen.
    let bilder = || fs::read_dir(p.join(".texwell/gemerkt")).unwrap().flatten().map(|e| e.file_name()).filter(|n| n.to_string_lossy().starts_with("bilder-")).collect::<std::collections::BTreeSet<_>>();
    let vorher = bilder();
    fs::write(p.join(&haupt).with_extension("pdf"), "neu").unwrap();
    fs::write(&datei, text.lines().map(|z| if z.trim().is_empty() { "\n".into() } else { format!("  {}\n", z) }).collect::<String>()).unwrap();
    let uhr = Instant::now();
    assert_eq!(lauf(&tex, &p, &auftrag(&haupt), &w).art, Art::Gut);
    println!("nur eingerückt: {:?}", uhr.elapsed());
    vorarbeiten(&tex, &p, &auftrag(&haupt), &w).unwrap();
    assert!(bilder().is_subset(&vorher), "neu gezeichnet");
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
    let r = uebersetzen(&tex, &t.p, &auftrag("main.tex"), &w, &w.anmelden(), &Melder { schritt: &|m| meldungen.lock().unwrap().push(m), anteil: &|_| {}, zwischenstand: &|| {} }).unwrap();
    assert_eq!(r.art, Art::Gut, "{:?} {:?}", r.hinweis, meldungen);
    println!("{:?}", meldungen.lock().unwrap());
    let t = projekt(&[("main.tex", "\\documentclass{article}\n\\usepackage{gibtesbestimmtnicht}\n\\begin{document}x\\end{document}\n")]);
    let r = lauf(&tex, &t.p, &auftrag("main.tex"), &Werkstatt::default());
    assert_eq!(r.art, Art::Fehler);
    assert!(r.hinweis.unwrap().contains("gibt es in TeX Live nicht"));
}

#[test]
fn balken_zeigt_echte_seiten() {
    let Some(tex) = tex() else { return };
    let seiten = "Text\\newpage\n".repeat(8);
    let t = projekt(&[("main.tex", &format!("\\documentclass{{article}}\n\\begin{{document}}\n{seiten}Ende\\end{{document}}\n"))]);
    let w = Werkstatt::default();
    let messen = |neu| {
        let werte = Mutex::new(Vec::new());
        let a = Auftrag { neu, ..auftrag("main.tex") };
        let r = uebersetzen(&tex, &t.p, &a, &w, &w.anmelden(), &Melder { schritt: &|_| {}, anteil: &|a| werte.lock().unwrap().push(a), zwischenstand: &|| {} }).unwrap();
        assert_eq!(r.art, Art::Gut, "{}", r.log);
        werte.into_inner().unwrap()
    };
    assert_eq!(messen(false)[0], None, "Beim ersten Mal ist der Umfang unbekannt");
    let zweites = messen(true);
    println!("{zweites:?}");
    assert!(zweites.len() >= 9 && zweites[0] == Some(0.0) && zweites.iter().any(|w| w.is_some_and(|w| w > 0.65)), "{zweites:?}");
}

#[test]
fn anleitung_laeuft_ohne_fehler() {
    let Some(tex) = tex() else { return };
    let t = tempfile::tempdir().unwrap();
    let p = crate::anleitung::anlegen(&t.path().join("Prüfung ß")).unwrap();
    let r = lauf(&tex, &p, &auftrag("main.tex"), &Werkstatt::default());
    assert!(matches!(r.art, Art::Gut) && !r.log.contains("Undefined control"), "{}", r.log);
    assert!(!r.log.contains("undefined references") && !r.log.contains("Overfull"), "{}", r.log);
}

/// Ein Klick in der Gliederung führt zur Überschrift, auch wenn davor eine neue Seite beginnt.
#[test]
fn ueberschriften_im_pdf() {
    let Some(tex) = tex() else { return };
    let kopf = "\\documentclass{scrreprt}\n\\usepackage{scrlayer-scrpage}\\ohead{\\headmark}\n\\providecommand{\\private}[1]{#1}\n\\newcommand{\\mychapter}[1]{\\clearpage\\refstepcounter{chapter}{\\Large #1}\\par}\n\\begin{document}\n\\tableofcontents\n";
    let haupt = format!("{kopf}\\include{{a}}\n\\chapter{{Zwei}}\nText\n\\section{{Darin}}\nText\n\\mychapter{{Drei}}\nText\n\\section{{Ende}}\n\\private{{Text}}\n\\end{{document}}\n");
    let t = projekt(&[("main.tex", &haupt), ("a.tex", "\\chapter{Eins}\nText\n\\newpage\nMehr\n\\section{Spaet}\nText\n")]);
    let (w, a) = (Werkstatt::default(), auftrag("main.tex"));
    let r = lauf(&tex, &t.p, &a, &w);
    assert_eq!(r.art, Art::Gut, "{}", r.log);
    let seite = |pfad: &str, zeile| zum_pdf(&tex, &t.p, "main.tex", pfad, zeile, true).unwrap().map(|s| (s.seite, s.y as i32, s.hoehe as i32));
    let alle = [seite("a.tex", 1), seite("a.tex", 5), seite("main.tex", 8), seite("main.tex", 10), seite("main.tex", 12), seite("main.tex", 14)];
    assert_eq!(alle.map(|s| s.map_or(0, |s| s.0)), [2, 3, 4, 4, 5, 5], "{alle:?}");
}
