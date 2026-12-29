use super::*;

/// Zwei Rechner und ein „GitHub“ als Ordner daneben. Umlaute und Leerzeichen gehören dazu.
struct Welt {
    _t: tempfile::TempDir,
    hier: Git,
    dort: Git,
}

fn schreiben(git: &Git, pfad: &str, text: &str) {
    let datei = git.projekt.join(pfad);
    fs::create_dir_all(datei.parent().unwrap()).unwrap();
    fs::write(datei, text).unwrap();
}
fn inhalt(git: &Git, pfad: &str) -> String {
    fs::read_to_string(git.projekt.join(pfad)).unwrap().replace("\r\n", "\n")
}
fn arten(git: &Git) -> Vec<(String, &'static str)> {
    git.lesen(None).unwrap().aenderungen.into_iter().map(|a| (a.pfad, a.art)).collect()
}
fn pfade(p: &[&str]) -> Vec<String> {
    p.iter().map(|p| p.to_string()).collect()
}
fn person(git: &Git) {
    for (n, w) in [("user.name", "Probe"), ("user.email", "probe@example.invalid"), ("commit.gpgsign", "false")] {
        git.tun(&["config", "--local", n, w]).unwrap();
    }
}

fn welt() -> Option<Welt> {
    programm()?;
    let t = tempfile::tempdir().unwrap();
    let ordner = |n: &str| {
        let o = t.path().join(n);
        fs::create_dir_all(&o).unwrap();
        Git::neu(&o).unwrap()
    };
    let (fern, hier, dort) = (ordner("fern.git"), ordner("Prüfung Öko"), ordner("Laptop"));
    fern.tun(&["init", "--quiet", "--bare", "--initial-branch=main"]).unwrap();
    for g in [&hier, &dort] {
        g.einrichten(Some("main.tex")).unwrap();
        person(g);
        g.tun(&["remote", "add", "origin", &fern.projekt.to_string_lossy()]).unwrap();
    }
    Some(Welt { _t: t, hier, dort })
}

#[test]
fn commit_nimmt_nur_das_gewaehlte() {
    let Some(w) = welt() else { return };
    let g = &w.hier;
    schreiben(g, "Kapitel ü/eins zwei.tex", "A\n");
    schreiben(g, "main.tex", "M\n");
    schreiben(g, "main.log", "x");
    schreiben(g, "messung.log", "1 2");
    schreiben(g, ".texwell/main.aux", "x");
    let u = g.lesen(None).unwrap();
    assert!(u.repository && u.person && u.zweig.as_deref() == Some("main") && u.groesser.is_none());
    assert_eq!(arten(g).iter().map(|a| a.0.as_str()).collect::<Vec<_>>(), [".gitignore", "Kapitel ü/eins zwei.tex", "main.tex", "messung.log"]);

    g.commit("Erster „Commit“", pfade(&["Kapitel ü/eins zwei.tex", "main.tex", ".gitignore"]), None, false).unwrap();
    assert_eq!(arten(g), [("messung.log".to_string(), "neu")]);
    let u = g.lesen(None).unwrap();
    assert_eq!((u.voraus, u.commits.len(), u.commits[0].titel.as_str(), u.commits[0].oben), (1, 1, "Erster „Commit“", false));

    // Anderswo Vorgemerktes bleibt draußen, Gelöschtes kommt mit.
    g.commit("Messung", pfade(&["messung.log"]), None, false).unwrap();
    schreiben(g, "main.tex", "M2\n");
    g.tun(&["add", "main.tex"]).unwrap();
    fs::remove_file(g.projekt.join("messung.log")).unwrap();
    assert_eq!(arten(g), [("main.tex".to_string(), "geaendert"), ("messung.log".to_string(), "weg")]);
    g.commit("Weg", pfade(&["messung.log"]), None, false).unwrap();
    assert_eq!(arten(g), [("main.tex".to_string(), "geaendert")]);
    assert_eq!(g.fassung("main.tex", "basis").unwrap().unwrap(), b"M\n");
    assert_eq!(g.fassung("fehlt.tex", "basis").unwrap(), None);
    assert!(g.commit("Leer", pfade(&["Kapitel ü/eins zwei.tex"]), None, false).is_err());
    assert!(g.fassung("../fern.git/HEAD", "basis").is_err());
}

#[test]
fn das_pdf_kommt_mit() {
    let Some(w) = welt() else { return };
    let g = &w.hier;
    let pdf = |g: &Git| g.lesen(Some("main.tex")).unwrap().pdf;
    schreiben(g, "main.tex", "M\n");
    assert_eq!(pdf(g), None);
    schreiben(g, ".texwell/anzeige/main.pdf", "%PDF eins");
    assert_eq!(pdf(g), Some(Pdf { pfad: "main.pdf".into(), neu: true, fremd: false }));
    // Auch wenn das Projekt sonst alle PDFs ausschließt.
    schreiben(g, ".gitignore", ".texwell/\n*.pdf\n");
    g.commit("Mit PDF", pfade(&["main.tex", ".gitignore"]), Some("main.tex"), false).unwrap();
    assert_eq!(g.fassung("main.pdf", "basis").unwrap().unwrap(), b"%PDF eins");
    assert!(!pdf(g).unwrap().neu && arten(g).is_empty());

    // Das nächste ersetzt es, ohne zu fragen, auch ohne andere Änderungen.
    schreiben(g, ".texwell/anzeige/main.pdf", "%PDF zwei");
    assert_eq!(pdf(g), Some(Pdf { pfad: "main.pdf".into(), neu: true, fremd: false }));
    g.commit("Neu", vec![], Some("main.tex"), false).unwrap();
    assert_eq!(g.fassung("main.pdf", "basis").unwrap().unwrap(), b"%PDF zwei");

    // Etwas Eigenes an dieser Stelle wird nicht still überschrieben.
    schreiben(g, "main.pdf", "von Hand");
    schreiben(g, ".texwell/anzeige/main.pdf", "%PDF drei");
    assert!(pdf(g).unwrap().fremd);
    assert!(g.commit("Nein", vec![], Some("main.tex"), false).is_err());
    assert_eq!(inhalt(g, "main.pdf"), "von Hand");
    g.commit("Ja", vec![], Some("main.tex"), true).unwrap();
    assert_eq!(inhalt(g, "main.pdf"), "%PDF drei");
}

#[test]
fn hin_und_her_ueber_github() {
    let Some(w) = welt() else { return };
    let (a, b) = (&w.hier, &w.dort);
    assert!(a.push().unwrap_err().contains("noch keinen Commit"));
    schreiben(a, "main.tex", "eins\nzwei\ndrei\n");
    schreiben(a, "Größe.tex", "G\n");
    a.commit("A", pfade(&["main.tex", "Größe.tex"]), None, false).unwrap();
    assert!(a.pull().unwrap_err().contains("noch nichts"));
    a.push().unwrap();
    let u = a.lesen(None).unwrap();
    assert!(u.voraus == 0 && u.commits[0].oben);

    // Der zweite Rechner hat noch keinen Commit, aber schon eine .gitignore.
    fs::remove_file(b.projekt.join(".gitignore")).unwrap();
    assert_eq!(b.pull().unwrap(), "neu");
    assert_eq!(inhalt(b, "main.tex"), "eins\nzwei\ndrei\n");
    assert_eq!(b.pull().unwrap(), "gleich");

    // Verschiedene Dateien: geht ohne Nachfrage zusammen.
    schreiben(b, "Größe.tex", "G2\n");
    b.commit("B", pfade(&["Größe.tex"]), None, false).unwrap();
    b.push().unwrap();
    schreiben(a, "main.tex", "eins\nZWEI\ndrei\n");
    a.commit("A2", pfade(&["main.tex"]), None, false).unwrap();
    assert!(a.push().unwrap_err().contains("erst auf „Pull“"));
    // Was noch nicht eingecheckt ist, wird nicht überschrieben.
    schreiben(a, "Größe.tex", "nur hier\n");
    let e = a.pull().unwrap_err();
    assert!(e.contains("Größe.tex") && e.contains("Commit"), "{e}");
    assert_eq!(inhalt(a, "Größe.tex"), "nur hier\n");
    a.tun(&["checkout", "--quiet", "--", "Größe.tex"]).unwrap();
    // Der fehlgeschlagene Pull hat den fremden Commit schon geladen.
    let u = a.lesen(None).unwrap();
    let c = |titel: &str| u.commits.iter().find(|c| c.titel == titel).unwrap();
    assert_eq!((c("B").hier, c("B").oben, c("A2").hier, c("A2").oben), (false, true, true, false));
    assert_eq!((&c("B").eltern, &c("A2").eltern), (&vec![c("A").id.clone()], &vec![c("A").id.clone()]));
    assert_eq!(a.pull().unwrap(), "neu");
    a.push().unwrap();
    let u = a.lesen(None).unwrap();
    assert!(u.commits.len() == 4 && u.commits[0].eltern.len() == 2 && u.commits.iter().all(|c| c.hier && c.oben));
    assert_eq!(inhalt(a, "Größe.tex"), "G2\n");
}

#[test]
fn konflikte_loesen_oder_zuruecknehmen() {
    let Some(w) = welt() else { return };
    let (a, b) = (&w.hier, &w.dort);
    for (p, t) in [("main.tex", "eins\nzwei\ndrei\n"), ("weg ü.tex", "W\n"), ("bild.png", "\0eins")] {
        schreiben(a, p, t);
    }
    a.commit("A", pfade(&["main.tex", "weg ü.tex", "bild.png"]), None, false).unwrap();
    a.push().unwrap();
    fs::remove_file(b.projekt.join(".gitignore")).unwrap();
    b.pull().unwrap();
    schreiben(b, "main.tex", "eins\ndort\ndrei\n");
    schreiben(b, "weg ü.tex", "geändert\n");
    schreiben(b, "bild.png", "\0dort");
    b.commit("B", pfade(&["main.tex", "weg ü.tex", "bild.png"]), None, false).unwrap();
    b.push().unwrap();
    schreiben(a, "main.tex", "eins\nhier\ndrei\n");
    schreiben(a, "bild.png", "\0hier");
    fs::remove_file(a.projekt.join("weg ü.tex")).unwrap();
    a.commit("A2", pfade(&["main.tex", "weg ü.tex", "bild.png"]), None, false).unwrap();

    assert_eq!(a.pull().unwrap(), "konflikt");
    let u = a.lesen(None).unwrap();
    assert!(u.zusammenfuehren && u.aenderungen.iter().filter(|a| a.art == "konflikt").count() == 3, "{:?}", u.aenderungen);
    a.tun(&["merge", "--abort"]).unwrap();
    assert_eq!(inhalt(a, "main.tex"), "eins\nhier\ndrei\n");
    assert!(!a.projekt.join("weg ü.tex").exists());

    assert_eq!(a.pull().unwrap(), "konflikt");
    assert!(inhalt(a, "main.tex").contains("<<<<<<< "));
    assert_eq!(a.fassung("main.tex", "meine").unwrap().unwrap(), b"eins\nhier\ndrei\n");
    assert_eq!(a.fassung("weg ü.tex", "meine").unwrap(), None);
    assert!(a.commit("Zu früh", vec![], None, false).unwrap_err().contains("Konflikte"));
    assert!(a.pull().is_err());
    schreiben(a, "main.tex", "eins\nhier und dort\ndrei\n");
    a.loesen("main.tex", "text").unwrap();
    a.loesen("bild.png", "andere").unwrap();
    a.loesen("weg ü.tex", "meine").unwrap();
    assert!(!a.projekt.join("weg ü.tex").exists());
    a.commit("Zusammengeführt", vec![], None, false).unwrap();
    a.push().unwrap();
    b.pull().unwrap();
    assert_eq!((inhalt(b, "main.tex"), inhalt(b, "bild.png")), ("eins\nhier und dort\ndrei\n".into(), "\0dort".into()));
    assert!(!b.projekt.join("weg ü.tex").exists());
}

#[test]
fn projekt_in_einem_groesseren_repository() {
    let Some(w) = welt() else { return };
    let g = &w.hier;
    schreiben(g, "Arbeit ü/main.tex", "M\n");
    schreiben(g, "daneben.txt", "D\n");
    let teil = Git::neu(&g.projekt.join("Arbeit ü")).unwrap();
    assert!(teil.lesen(None).unwrap().groesser.is_some());
    assert_eq!(arten(&teil), [("main.tex".to_string(), "neu")]);
    teil.commit("Nur das Projekt", pfade(&["main.tex"]), None, false).unwrap();
    assert!(arten(&teil).is_empty());
    assert_eq!(teil.fassung("main.tex", "basis").unwrap().unwrap(), b"M\n");
    assert!(arten(g).iter().any(|a| a.0 == "daneben.txt"));
    // Commits ohne Dateien des Projekts fehlen, die Kette bleibt trotzdem ganz.
    g.commit("Daneben", pfade(&["daneben.txt"]), None, false).unwrap();
    schreiben(&teil, "main.tex", "M2\n");
    teil.commit("Zweiter", pfade(&["main.tex"]), None, false).unwrap();
    let u = teil.lesen(None).unwrap();
    assert_eq!(u.commits.iter().map(|c| c.titel.as_str()).collect::<Vec<_>>(), ["Zweiter", "Nur das Projekt"]);
    assert_eq!(u.commits[0].eltern, [u.commits[1].id.clone()]);
    // Ein weiteres Repository darin legt Texwell nicht an.
    teil.einrichten(None).unwrap();
    assert!(!teil.projekt.join(".git").exists());
}

#[test]
fn ohne_repository_und_ignorieren() {
    if programm().is_none() {
        return;
    }
    let t = tempfile::tempdir().unwrap();
    let g = Git::neu(t.path()).unwrap();
    assert!(!g.lesen(Some("main.tex")).unwrap().repository);
    schreiben(&g, ".gitignore", "*.bak");
    ignorieren(t.path(), Some("main.tex")).unwrap();
    ignorieren(t.path(), Some("main.tex")).unwrap();
    assert_eq!(inhalt(&g, ".gitignore"), "*.bak\n.texwell/\n");
}

#[test]
fn adressen() {
    assert_eq!(adresse_pruefen(" https://github.com/name/arbeit.git/ ").unwrap(), "https://github.com/name/arbeit.git");
    for schlecht in ["", "github.com/name/arbeit", "https://github.com/name", "ext::sh -c x", "--upload-pack=x", "file:///c:/x/y", "https://ich:geheim@github.com/a/b", "https://github.com/a/b c"] {
        assert!(adresse_pruefen(schlecht).is_err(), "{schlecht}");
    }
    assert_eq!(ohne_zugang("https://ich:geheim@github.com/a/b.git"), "https://github.com/a/b.git");
    assert_eq!(seite("git@github.com:a/b.git").unwrap(), "https://github.com/a/b");
    assert_eq!(seite("https://ich:geheim@github.com/a/b.git").unwrap(), "https://github.com/a/b");
    assert_eq!(seite("C:\\fern.git"), None);
}

#[test]
fn meldungen_auf_deutsch() {
    assert!(erklaeren("fatal: unable to access 'https://github.com/a/b/': Could not resolve host: github.com").contains("Internet"));
    assert!(erklaeren("remote: Repository not found.").contains("gibt es nicht"));
    assert_eq!(erklaeren("fatal: etwas anderes"), "Git meldet: fatal: etwas anderes");
}
