use super::*;
use std::io::Write;

/// Die Word-Datei entsteht aus den Teilen in `probe/`, die Bilder kommen erst hier dazu.
const TEILE: [(&str, &str); 8] = [
    ("[Content_Types].xml", include_str!("probe/[Content_Types].xml")),
    ("_rels/.rels", include_str!("probe/_rels/.rels")),
    ("docProps/core.xml", include_str!("probe/docProps/core.xml")),
    ("word/_rels/document.xml.rels", include_str!("probe/word/_rels/document.xml.rels")),
    ("word/styles.xml", include_str!("probe/word/styles.xml")),
    ("word/numbering.xml", include_str!("probe/word/numbering.xml")),
    ("word/footnotes.xml", include_str!("probe/word/footnotes.xml")),
    ("word/comments.xml", include_str!("probe/word/comments.xml")),
];
const DOKUMENT: &str = include_str!("probe/word/document.xml");
const PNG: &[u8] = include_bytes!("../../icons/32x32.png");

/// Eine kleine Vektorgrafik von Windows: ein schwarzes Rechteck.
fn emf() -> Vec<u8> {
    // Schwarzer Pinsel aus dem Vorrat von Windows, das Rechteck, Ende.
    let saetze: [Vec<u32>; 3] = [vec![37, 12, 0x8000_0004], vec![43, 24, 10, 10, 90, 90], vec![14, 20, 0, 0, 20]];
    let laenge: u32 = 88 + saetze.iter().map(|s| s[1]).sum::<u32>();
    let mut kopf: Vec<u32> = vec![1, 88, 0, 0, 100, 100, 0, 0, 2646, 2646, 0x464d_4520, 0x0001_0000, laenge, saetze.len() as u32 + 1, 1, 0, 0, 0, 1920, 1080, 508, 286];
    kopf.extend(saetze.concat());
    kopf.iter().flat_map(|w| w.to_le_bytes()).collect()
}

fn packen(ziel: &Path, dokument: &str) {
    let mut z = zip::ZipWriter::new(fs::File::create(ziel).unwrap());
    let kaputt = b"kein Bild".to_vec();
    let bilder = [("word/media/image1.png", PNG.to_vec()), ("word/media/image2.emf", emf()), ("word/media/image3.emf", kaputt)];
    let teile = TEILE.iter().map(|(p, t)| (*p, t.as_bytes().to_vec())).chain([("word/document.xml", dokument.as_bytes().to_vec())]).chain(bilder);
    for (pfad, inhalt) in teile {
        z.start_file(pfad, zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(&inhalt).unwrap();
    }
    z.finish().unwrap();
}

/// Ohne Pandoc entfallen die echten Läufe. `TEXWELL_PANDOC` nennt ein bestimmtes.
fn pandoc() -> Option<PathBuf> {
    let p = std::env::var_os("TEXWELL_PANDOC").map(PathBuf::from).or_else(vorhandenes);
    if p.is_none() {
        eprintln!("ÜBERSPRUNGEN: kein Pandoc gefunden");
    }
    p
}

/// `TEXWELL_WORD_ZIEL` behält das Ergebnis zum Ansehen.
fn importieren(dokument: &str, name: &str) -> Option<(tempfile::TempDir, PathBuf, Vec<String>)> {
    let pandoc = pandoc()?;
    let t = tempfile::tempdir().unwrap();
    let (quelle, ziel) = (t.path().join("Größe & Maß.docx"), std::env::var_os("TEXWELL_WORD_ZIEL").map_or_else(|| t.path().join("Prüfung ß"), PathBuf::from).join(name));
    packen(&quelle, dokument);
    let mut hinweise = Vec::new();
    neuer_ordner(&ziel, |b| umwandeln(&pandoc, &quelle, b, &Abbruch::default(), &|_, _| {}).map(|h| hinweise = h)).unwrap();
    Some((t, ziel, hinweise))
}

fn pdf(projekt: &Path) -> Option<()> {
    use crate::kompilieren::*;
    let Some(tex) = texlive::finden() else {
        eprintln!("ÜBERSPRUNGEN: kein TeX Live gefunden");
        return None;
    };
    let auftrag = Auftrag { haupt: "main.tex".into(), engine: Engine::Pdflatex, shell_escape: false, neu: false, merken: false };
    let w = Werkstatt::default();
    let r = uebersetzen(&tex, projekt, &auftrag, &w, &w.anmelden(), &Melder { schritt: &|_| {}, anteil: &|_| {}, zwischenstand: &|| {} }).unwrap();
    assert_eq!(r.art, Art::Gut, "{:?}\n{}", r.hinweis, r.log);
    for schlecht in ["undefined references", "Overfull \\hbox", "multiply defined", "Token not allowed"] {
        assert!(!r.log.contains(schlecht), "{schlecht}\n{}", r.log);
    }
    Some(())
}

#[test]
fn word_wird_sauberes_latex_bis_zum_pdf() {
    let Some((_t, projekt, hinweise)) = importieren(DOKUMENT, "kurz") else { return };
    let main = fs::read_to_string(projekt.join("main.tex")).unwrap();
    eprintln!("{main}\n{hinweise:#?}");
    for da in [
        "{scrartcl}",
        "\\title{Messung der Größe}\n\\subtitle{Ein Versuch \\& mehr}\n\\author{Erika Mustermann}",
        "\\maketitle\n\n\\tableofcontents\n\n\\section{Einleitung}",
        "\\textbf{fettem} und \\emph{kursivem} Wort, 50 \\% von A\\_B \\& C\\#, „Zitat“, 5~°C, $\\alpha$ $\\rightarrow$ $\\beta$, m²\\footnote{Eine Fußnote mit 100 \\% Größe.}.",
        "\\href{https://example.org/a_b?x=1\\&y=50\\%25\\#teil}{diese Seite}",
        "Abbildung~\\ref{fig:der-versuchsaufbau-fuer-grosse-laengen} sowie Abschnitt~\\ref{sec:aufbau}, H\\textsubscript{2}O",
        "\\includegraphics[width=0.5\\textwidth]{bilder/der-versuchsaufbau-fuer-grosse-laengen.png}\n  \\caption{Der Versuchsaufbau für große Längen}\n  \\label{fig:der-versuchsaufbau-fuer-grosse-laengen}",
        "\\subsection{Aufbau}\n\\label{sec:aufbau}",
        "\\begin{itemize}\n  \\item Erstens\n  \\item Zweitens\n    \\begin{itemize}\n      \\item Darunter",
        "\\begin{enumerate}[label=\\alph*)]",
        "Es gilt $x^{2}$ und\n\\[\n  E = \\frac{1}{2}m \\cdot v_{\\text{zulässig}}\n\\]",
        "\\begin{equation}\n  a = b\n  \\label{eq:1}\n\\end{equation}",
        "\\begin{equation}\n  c = d\n  \\label{eq:2}\n\\end{equation}",
        "\\caption{Werte}\n  \\label{tab:werte}\n  \\begin{tabular}{lrl}\n    \\toprule\n    Größe & Wert & Einheit \\\\\n    \\midrule",
        "\\multirow{2}{*}{Länge\\footnotemark{}} & 1,5 & m \\\\\n     & 150 & cm \\\\\n    \\multicolumn{2}{l}{Zusammen} & ja \\\\\n    \\bottomrule",
        "\\end{table}\n\\footnotetext{Fußnote in der Tabelle.}",
        "Laut Tabelle~\\ref{tab:werte} passt es.",
        "\\includegraphics[width=0.25\\textwidth]{bilder/skizze.png}\n  \\caption{Skizze}",
        "\\fbox{Hier fehlt ein Bild",
        "\\begin{quote}\n  Weisheit\n\\end{quote}",
        "Zeile eins\\\\\nZeile zwei",
    ] {
        assert!(main.contains(da), "Es fehlt:\n{da}");
    }
    for weg in ["hypertarget", "tightlist", "{}{}", "Inhaltsverzeichnis", "media/", "\u{1}", "phantomsection", "Abbildung 1"] {
        assert!(!main.contains(weg), "Zu viel: {weg}");
    }
    let mut da: Vec<_> = fs::read_dir(&projekt).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
    da.sort();
    assert_eq!(da, ["bilder", "main.tex"], "keine Reste");
    let skizze = fs::read(projekt.join("bilder/skizze.png")).unwrap();
    assert!(skizze.starts_with(b"\x89PNG") && skizze.len() > 500, "EMF wird PNG");
    let alles = hinweise.join("\n");
    for h in ["SmartArt", "zugeschnittenes Bild", "Kommentar", "Nachverfolgte", "Ein Bild ließ sich nicht umwandeln"] {
        assert!(alles.contains(h) && main.contains(h), "{h}\n{alles}");
    }
    pdf(&projekt);
}

/// Eine lange Arbeit mit getippten Nummern, breiten und langen Tabellen und allem, was selten vorkommt.
#[test]
fn lange_arbeit_bekommt_kapitel() {
    let absatz = |t: &str| format!("<w:p><w:r><w:t xml:space=\"preserve\">{t}</w:t></w:r></w:p>");
    let kopf = |t: &str, e: u8| format!("<w:p><w:pPr><w:pStyle w:val=\"berschrift{e}\"/></w:pPr><w:r><w:t>{t}</w:t></w:r></w:p>");
    let tabelle = |zeilen: usize, text: &str| {
        let zeile = format!("<w:tr>{}</w:tr>", [text, "[1] \\ {x}", "3"].map(|t| format!("<w:tc><w:tcPr/>{}</w:tc>", absatz(t))).concat());
        format!("<w:tbl><w:tblPr/><w:tblGrid>{}</w:tblGrid>{}</w:tbl>", "<w:gridCol w:w=\"3000\"/>".repeat(3), zeile.repeat(zeilen))
    };
    let langer = absatz(&"Wörter der langen Arbeit und noch mehr davon. ".repeat(120));
    let mut rumpf = absatz("Vorwort vor allem anderen.");
    rumpf += &kopf("1 Einleitung", 1);
    rumpf += &(langer.clone() + &absatz("Siehe Tabelle 1 und Abb. 7, Alter ägyptischer Text 漢 und a\u{308}.") + &tabelle(3, &"sehr langer Text in einer Zelle ".repeat(6)) + &absatz("Tabelle 1: Breite Werte"));
    rumpf += &(kopf("2 Größe der Welle", 1) + &langer + &kopf("2.1 Lange Liste", 2) + &tabelle(45, "kurz"));
    // Tabelle in einer Tabelle und ein Kasten mit nur einer Zelle.
    rumpf += &format!("<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w=\"3000\"/><w:gridCol w:w=\"3000\"/></w:tblGrid><w:tr><w:tc><w:tcPr/>{}{}</w:tc><w:tc><w:tcPr/>{}{}</w:tc></w:tr><w:tr><w:tc><w:tcPr/>{}</w:tc></w:tr></w:tbl>", tabelle(2, "innen"), absatz(""), absatz("Erster"), absatz("Zweiter"), absatz("allein"));
    rumpf += &format!("<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w=\"3000\"/></w:tblGrid><w:tr><w:tc><w:tcPr/>{}</w:tc></w:tr></w:tbl>", absatz("Merkkasten"));
    // Alle Zeichen, die Texwell unverändert durchlässt, müssen sich auch setzen lassen.
    let zeichen: String = ('\u{a1}'..='\u{17e}').chain("–—‘’‚“”„†‡•…‰‹›€™".chars()).chain("αβγδεζηθϑικλμνξπρςστυφϕχψωΓΔΘΛΞΠΣΥΦΨΩ←→↔↑↓⇐⇒⇔↦⟶−∓∙∗∘⊗⊕≤≥≪≫≠≈≡≅∼≃≙∝∞∂∇√∑∏∫∮∈∉∋⊂⊆⊃⊇∪∩∅∖∀∃∧∨⊥∥∠∣ℝℕℤℚℂℓℏ⟨⟩⌈⌉⌊⌋⋯⋮′″✓✗☐☑■▲★½⅓⅔⅛⁵₂⁻".chars()).flat_map(|c| [c, ' ']).collect();
    rumpf += &(kopf("3 Schluss mit 5 \u{3b1}", 1) + &langer + &absatz(&zeichen));
    let dokument = format!("{}<w:body>{rumpf}<w:sectPr/></w:body></w:document>", DOKUMENT.split("<w:body>").next().unwrap());
    let Some((_t, projekt, hinweise)) = importieren(&dokument, "lang") else { return };
    let lies = |p: &str| fs::read_to_string(projekt.join(p)).unwrap_or_else(|e| panic!("{p}: {e}"));
    let main = lies("main.tex");
    eprintln!("{main}\n{hinweise:#?}");
    assert!(main.contains("{scrreprt}") && !main.contains("\\maketitle"));
    assert!(main.contains("Vorwort vor allem anderen.\n\n\\input{kapitel/01_einleitung}\n\\input{kapitel/02_groesse_der_welle}\n\\input{kapitel/03_schluss_mit_5}\n\n\\end{document}"));
    let eins = lies("kapitel/01_einleitung.tex");
    assert!(eins.starts_with("\\chapter{Einleitung}\n\nWörter"));
    assert!(eins.contains("Siehe Tabelle~\\ref{tab:breite-werte} und Abb. 7, Alter ägyptischer Text [?] und ä."), "{eins}");
    assert!(eins.contains("\\caption{Breite Werte}") && eins.contains("\\begin{tabularx}{\\linewidth}{Lll}"), "{eins}");
    let zwei = lies("kapitel/02_groesse_der_welle.tex");
    assert!(zwei.contains("\\section{Lange Liste}") && zwei.contains("\\begin{longtable}") && zwei.contains("{}[1] \\textbackslash{} \\{x\\}"), "{zwei}");
    assert!(zwei.contains("Erster\\newline Zweiter") && zwei.ends_with("Merkkasten\n"), "{zwei}");
    assert!(hinweise.iter().any(|h| h.contains('漢')));
    pdf(&projekt);
}

#[test]
fn leer_und_andere_sprache() {
    let dokument = format!("{}<w:body><w:p><w:r><w:rPr><w:lang w:val=\"fr-FR\"/></w:rPr></w:r></w:p></w:body></w:document>", DOKUMENT.split("<w:body>").next().unwrap());
    let Some((_t, projekt, _)) = importieren(&dokument, "leer") else { return };
    assert!(fs::read_to_string(projekt.join("main.tex")).unwrap().contains("kein Text"));
    pdf(&projekt);
    let v = Vorgaben { sprache: "french".into(), textbreite: 6.0, nummern: true, titel: Some("Été".into()), autor: None };
    let absatz = |t: &str| serde_json::json!({ "t": "Para", "c": [{ "t": "Str", "c": t }] });
    let f = latex::schreiben(&serde_json::json!({ "meta": {}, "blocks": [absatz("été"), absatz("Texte")] }), &v, &mut |_| None);
    // Der Titel stand noch einmal im Text.
    assert!(f.dateien[0].1.contains("[french, provide=*]{babel}") && f.dateien[0].1.contains("\\maketitle\n\nTexte"), "{}", f.dateien[0].1);
    fs::write(projekt.join("main.tex"), &f.dateien[0].1).unwrap();
    pdf(&projekt);
}

#[test]
fn falsche_dateien_und_abbruch() {
    let t = tempfile::tempdir().unwrap();
    let datei = t.path().join("a.docx");
    fs::write(&datei, [0xd0, 0xcf, 0x11, 0xe0, 1, 2]).unwrap();
    assert!(Archiv::oeffnen(&datei).err().unwrap().contains("Passwort"));
    fs::write(&datei, "Text").unwrap();
    assert!(Archiv::oeffnen(&datei).err().unwrap().contains("keine lesbare Word-Datei"));
    if let Some(pandoc) = pandoc() {
        packen(&datei, DOKUMENT);
        let (ab, ziel) = (Abbruch::default(), t.path().join("Projekt"));
        ab.abbrechen();
        assert_eq!(neuer_ordner(&ziel, |b| umwandeln(&pandoc, &datei, b, &ab, &|_, _| {}).map(drop)).unwrap_err(), ABGEBROCHEN);
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 1, "keine Baustelle übrig");
    }
}

#[test]
fn liest_angaben_aus_der_datei() {
    assert!(nummeriert(TEILE[4].1) && !nummeriert("<w:style w:x=\"\"><w:name w:val=\"heading 1\"/></w:style>"));
    assert_eq!(sprache(TEILE[4].1, ""), "ngerman");
    assert_eq!(sprache("<w:lang w:val=\"en-US\"/>", "x the y of z"), "english");
    assert_eq!(sprache("<w:lang w:val=\"en-US\"/>", "x der y und z"), "ngerman");
    assert!((textbreite(DOKUMENT) - 6.3).abs() < 0.01);
    assert_eq!(inhalt("<a><dc:title>A &amp; B</dc:title></a>", "dc:title").as_deref(), Some("A & B"));
    assert!(neu_genug("pandoc.exe 3.15\nx") && neu_genug("pandoc 3.20.1") && !neu_genug("pandoc 3.9") && !neu_genug("pandoc 2.19") && !neu_genug(""));
}

/// Lädt 46 MB: cargo test --release pandoc_laden -- --ignored --nocapture
#[test]
#[ignore]
fn pandoc_laden() {
    let t = tempfile::tempdir().unwrap();
    let ort = t.path().join("Prüfung ß").join("pandoc").join(VERSION);
    if vorhandenes().is_none() {
        let p = einrichten(&ort, &Abbruch::default(), &|s, a| println!("{s} {a:?}")).unwrap();
        assert!(p.is_file() && eigenes(&ort).is_some() && !ort.with_file_name("download.zip").exists());
    }
}

/// Viele fremde Dateien nacheinander bis zum PDF, ohne feste Erwartung an den Text:
/// TEXWELL_WORD_PROBEN=Ordner cargo test --release viele_word_dateien -- --ignored --nocapture
#[test]
#[ignore]
fn viele_word_dateien() {
    use crate::kompilieren::*;
    let (Some(pandoc), Some(tex)) = (pandoc(), texlive::finden()) else { return };
    let t = tempfile::tempdir().unwrap();
    let ziele = std::env::var_os("TEXWELL_WORD_ZIEL").map_or_else(|| t.path().to_path_buf(), PathBuf::from);
    let mut schlecht = Vec::new();
    for e in fs::read_dir(std::env::var_os("TEXWELL_WORD_PROBEN").unwrap()).unwrap().flatten().filter(|e| e.path().extension().is_some_and(|e| e == "docx")) {
        let name = e.path().file_stem().unwrap().to_string_lossy().into_owned();
        let ziel = ziele.join(&name);
        let mut hinweise = Vec::new();
        if let Err(f) = neuer_ordner(&ziel, |b| umwandeln(&pandoc, &e.path(), b, &Abbruch::default(), &|_, _| {}).map(|h| hinweise = h)) {
            schlecht.push(format!("{name}: {f}"));
            continue;
        }
        let auftrag = Auftrag { haupt: "main.tex".into(), engine: Engine::Pdflatex, shell_escape: false, neu: false, merken: false };
        let w = Werkstatt::default();
        let r = uebersetzen(&tex, &ziel, &auftrag, &w, &w.anmelden(), &Melder { schritt: &|_| {}, anteil: &|_| {}, zwischenstand: &|| {} }).unwrap();
        println!("{name}: {:?} {hinweise:?}", r.art);
        let zeilen: Vec<_> = r.log.lines().filter(|z| z.starts_with('!') || z.contains(".tex:") || z.contains("undefined") || z.contains("Token not allowed") || z.contains("No pages")).take(4).collect();
        if r.art != Art::Gut || !zeilen.is_empty() {
            schlecht.push(format!("{name}: {:?} {zeilen:#?}", r.art));
        }
    }
    assert!(schlecht.is_empty(), "{}", schlecht.join("\n"));
}
