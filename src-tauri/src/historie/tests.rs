use super::*;
use tempfile::TempDir;

struct Probe {
    ort: TempDir,
    ablage: Ablage,
    merker: Merker,
    zeit: u64,
}

const VIEL: &str = "eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig";

impl Probe {
    fn neu() -> Self {
        let ort = tempfile::tempdir().unwrap();
        let projekt = ort.path().join("Prüfung ß");
        fs::create_dir(&projekt).unwrap();
        let ablage = Ablage::neu(&ort.path().join("historie"), &projekt);
        Self { ort, ablage, merker: Merker::new(), zeit: 1000 }
    }
    fn datei(&self, pfad: &str, text: &str) {
        let ziel = self.ablage.projekt.join(pfad);
        fs::create_dir_all(ziel.parent().unwrap()).unwrap();
        fs::write(ziel, text).unwrap();
    }
    fn lies(&self, pfad: &str) -> Option<String> {
        fs::read_to_string(self.ablage.projekt.join(pfad)).ok()
    }
    fn sichern(&mut self, wunsch: Wunsch) -> bool {
        self.zeit += 1000;
        let mut h = self.ablage.laden().unwrap();
        self.ablage.sichern(&mut h, &mut self.merker, wunsch, self.zeit).unwrap()
    }
    fn zwang(&mut self) -> u64 {
        assert!(self.sichern(Wunsch { zwang: true, ..Default::default() }));
        self.h().kopf.unwrap()
    }
    fn zurueck(&mut self, id: u64, nur: Option<&str>) -> Ergebnis<Zurueck> {
        self.zeit += 1000;
        let mut h = self.ablage.laden().unwrap();
        let nur = nur.map(|n| n.split('|').map(String::from).collect::<Vec<_>>());
        self.ablage.herstellen(&mut h, &mut self.merker, id, nur.as_deref(), self.zeit, |weg| {
            weg.iter().for_each(|w| fs::remove_file(w).unwrap());
            Ok(())
        })
    }
    fn h(&self) -> Historie {
        self.ablage.laden().unwrap()
    }
    fn eltern(&self) -> Vec<(u64, Option<u64>)> {
        self.h().staende.iter().map(|s| (s.id, s.eltern)).collect()
    }
    fn objekte(&self) -> usize {
        fs::read_dir(self.ablage.ordner.join("objekte")).unwrap().map(|f| fs::read_dir(f.unwrap().path()).unwrap().count()).sum()
    }
}

#[test]
fn ein_wort_ist_noch_kein_stand() {
    let mut p = Probe::neu();
    assert!(!p.sichern(Wunsch::default()), "leeres Projekt");
    p.datei("main.tex", "Hallo Welt");
    assert!(p.sichern(Wunsch::default()), "der erste Stand kommt immer");
    assert!(!p.sichern(Wunsch::default()), "nichts geändert");
    p.datei("main.tex", "Hallo schöne Welt");
    assert!(!p.sichern(Wunsch::default()));
    // Kleine Änderungen sammeln sich, bis es genug sind.
    p.datei("main.tex", &format!("Hallo schöne Welt {VIEL}"));
    assert!(p.sichern(Wunsch::default()));
    p.datei("neu.tex", "");
    assert!(p.sichern(Wunsch::default()), "eine neue Datei zählt immer");
    p.datei("main.tex", "Hallo");
    assert!(p.sichern(Wunsch::default()), "viel gelöscht");
    p.datei("main.tex", "Hallo du");
    p.zeit += EIN_TAG;
    assert!(p.sichern(Wunsch::default()), "nach einem Tag auch Kleines");
}

#[test]
fn zurueck_und_weiterarbeiten_gibt_einen_ast() {
    let mut p = Probe::neu();
    p.datei("main.tex", "eins");
    let a = p.zwang();
    p.datei("main.tex", "zwei");
    p.datei("kapitel/neu.tex", "neu");
    let b = p.zwang();
    // Noch nicht gesichert, darf beim Zurückgehen nicht verloren gehen.
    p.datei("main.tex", "drei");
    let r = p.zurueck(a, None).unwrap();
    assert_eq!(r.weg, ["kapitel/neu.tex"]);
    assert_eq!((p.lies("main.tex").unwrap().as_str(), p.lies("kapitel/neu.tex")), ("eins", None));
    assert!(!p.ablage.projekt.join("kapitel").exists(), "der leere Ordner ist weg");
    let c = b + 1;
    assert_eq!(p.eltern(), [(a, None), (b, Some(a)), (c, Some(b))]);
    assert_eq!(p.h().kopf, Some(a));
    // Nichts geändert: kein neuer Stand.
    assert!(!p.sichern(Wunsch { zwang: true, ..Default::default() }));
    p.datei("main.tex", "vier");
    let d = p.zwang();
    assert_eq!(p.eltern()[3], (d, Some(a)));
    // Und wieder zum verlassenen Ast.
    p.zurueck(c, None).unwrap();
    assert_eq!((p.lies("main.tex").unwrap().as_str(), p.lies("kapitel/neu.tex").as_deref()), ("drei", Some("neu")));
    assert_eq!(p.eltern().len(), 4, "der Stand davor war schon gesichert");
}

#[test]
fn holt_eine_einzelne_datei_zurueck() {
    let mut p = Probe::neu();
    p.datei("a.tex", "a1");
    p.datei("b.tex", "b1");
    let alt = p.zwang();
    p.datei("a.tex", "a2");
    p.datei("b.tex", "b2");
    p.datei("c.tex", "c2");
    let r = p.zurueck(alt, Some("a.tex")).unwrap();
    assert!(r.weg.is_empty() && r.geblieben.is_empty());
    assert_eq!([p.lies("a.tex"), p.lies("b.tex"), p.lies("c.tex")].map(Option::unwrap), ["a1", "b2", "c2"]);
    assert_eq!(p.h().kopf, Some(alt + 1), "die Linie geht weiter, kein neuer Ast");
    assert_eq!(p.zurueck(alt, Some("c.tex")).unwrap().weg, ["c.tex"]);
}

#[test]
fn hoechstens_fuenfzig_und_benannte_bleiben() {
    let mut p = Probe::neu();
    p.datei("main.tex", "0");
    p.zwang();
    p.datei("main.tex", "Abgabe");
    p.sichern(Wunsch { name: Some("Abgabe".into()), ..Default::default() });
    for i in 1..=60 {
        p.datei("main.tex", &format!("Text {i}"));
        p.zwang();
    }
    let h = p.h();
    assert_eq!(h.staende.len(), HOECHSTENS + 1);
    assert_eq!((h.staende[0].name.as_deref(), h.staende[0].eltern), (Some("Abgabe"), None));
    assert_eq!(h.staende[1].eltern, Some(h.staende[0].id), "hängt am nächsten, der noch da ist");
    assert_eq!(p.objekte(), HOECHSTENS + 1, "was keiner mehr braucht, ist gelöscht");
    // Zum ältesten ohne Namen zurück, obwohl der Schritt selbst einen neuen Stand anlegt.
    let alt = h.staende[1].id;
    p.datei("main.tex", "ungesichert");
    p.zurueck(alt, None).unwrap();
    assert_eq!(p.lies("main.tex").unwrap(), "Text 11");
    for i in 1..=3 {
        p.zurueck(p.h().staende.last().unwrap().id, None).unwrap();
        p.datei("main.tex", &format!("weiter {i}"));
        p.zwang();
    }
    assert_eq!(p.h().staende.iter().filter(|s| s.name.is_none()).count(), HOECHSTENS);
}

#[test]
fn hilfsdateien_und_unlesbares_bleiben_liegen() {
    let mut p = Probe::neu();
    p.datei("main.tex", "eins");
    p.datei("main.aux", "x");
    p.datei("main.synctex.gz", "x");
    p.datei("messung.log", "1 2 3");
    p.datei(".texwell/x", "x");
    let a = p.zwang();
    let namen = |p: &Probe| p.h().staende.last().unwrap().inhalt.dateien.keys().cloned().collect::<Vec<_>>();
    assert_eq!(namen(&p), ["main.tex", "messung.log"]);
    let gross = fs::File::create(p.ablage.projekt.join("film.mp4")).unwrap();
    gross.set_len(MAX_DATEI + 1).unwrap();
    drop(gross);
    p.datei("main.tex", "zwei");
    p.zwang();
    assert_eq!(p.h().staende[1].inhalt.ausgelassen["film.mp4"], "über 50 MB");
    let r = p.zurueck(a, None).unwrap();
    assert!(r.weg.is_empty());
    assert!(p.ablage.projekt.join("film.mp4").exists() && p.lies("main.aux").is_some());
}

#[test]
fn schreibweise_und_schaeden() {
    let mut p = Probe::neu();
    p.datei("Bild.tex", "gleich");
    let a = p.zwang();
    fs::rename(p.ablage.projekt.join("Bild.tex"), p.ablage.projekt.join("bild.tex")).unwrap();
    let b = p.zwang();
    p.zurueck(a, None).unwrap();
    assert_eq!(p.lies("Bild.tex").unwrap(), "gleich");
    let namen: Vec<_> = fs::read_dir(&p.ablage.projekt).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    assert_eq!(namen, ["Bild.tex"]);
    // Ein beschädigter Stand ändert nichts am Projekt.
    p.datei("Bild.tex", "neu");
    let c = p.zwang();
    let hash = summe("gleich".as_bytes());
    fs::write(p.ablage.objekt(&hash), "kaputt").unwrap();
    assert!(p.zurueck(b, None).unwrap_err().contains("beschädigt"));
    assert_eq!((p.lies("Bild.tex").unwrap().as_str(), p.h().kopf), ("neu", Some(c)));
    // Eine kaputte Liste wird aufgehoben, danach geht es neu los.
    fs::write(p.ablage.ordner.join("historie.json"), "{kaputt").unwrap();
    assert!(p.h().staende.is_empty());
    assert!(fs::read_dir(p.ort.path().join("historie")).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().contains("defekt")));
}

#[test]
fn uebersicht_zeigt_aenderungen_und_jetzt() {
    let mut p = Probe::neu();
    p.datei("a.tex", "1");
    p.datei("b.tex", "1");
    p.zwang();
    p.datei("a.tex", "2");
    fs::remove_file(p.ablage.projekt.join("b.tex")).unwrap();
    p.zwang();
    p.datei("c.tex", "3");
    let u = p.ablage.uebersicht(&p.h(), &mut p.merker).unwrap();
    let paar = |l: &[Aenderung]| l.iter().map(|a| (a.pfad.clone(), a.art)).collect::<Vec<_>>();
    assert_eq!(paar(&u.staende[0].aenderungen), [("a.tex".into(), Art::Geaendert), ("b.tex".into(), Art::Weg)]);
    assert_eq!(paar(&u.jetzt), [("c.tex".into(), Art::Neu)]);
    // Ein Name ohne Änderung benennt den jetzigen Stand.
    p.zwang();
    assert!(!p.sichern(Wunsch { name: Some("Abgabe".into()), ..Default::default() }));
    assert_eq!(p.h().staende.last().unwrap().name.as_deref(), Some("Abgabe"));
}

#[test]
fn nimmt_eine_antwort_von_claude_zurueck() {
    let mut p = Probe::neu();
    p.datei("a.tex", "alt");
    p.datei("b.tex", "alt");
    p.datei("meins.tex", "alt");
    let vor = p.zwang();
    // Ohne Änderung entsteht kein neuer Stand, der vorhandene bekommt den Anlass. Aber nur einmal.
    let anlass = |t: &str| Wunsch { zwang: true, name: None, anlass: Some(t.into()) };
    assert!(!p.sichern(anlass("Vor Claude: eins")));
    assert!(!p.sichern(anlass("Vor Claude: zwei")));
    assert_eq!(p.h().stand(vor).unwrap().anlass.as_deref(), Some("Vor Claude: eins"));
    p.datei("a.tex", "neu");
    fs::remove_file(p.ablage.projekt.join("b.tex")).unwrap();
    p.datei("neu.tex", "neu");
    assert!(p.sichern(anlass("Claude: zwei")));
    p.datei("meins.tex", "weiter");
    let r = p.zurueck(vor, Some("a.tex|b.tex|neu.tex")).unwrap();
    assert_eq!(r.weg, ["neu.tex"]);
    assert_eq!((p.lies("a.tex"), p.lies("b.tex"), p.lies("neu.tex"), p.lies("meins.tex")), (Some("alt".into()), Some("alt".into()), None, Some("weiter".into())));
}
