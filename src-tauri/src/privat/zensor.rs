//! Ersetzt private Angaben durch Platzhalter wie `PrivatAA` und setzt sie wieder ein.
//! Jede Schreibweise bekommt einen eigenen Platzhalter. So kommt beim Zurücksetzen genau das heraus, was vorher dastand.
//! Nur Buchstaben, damit er auch in Dateinamen, Labels, Quellenkürzeln und Befehlsnamen funktioniert.

use crate::dateien::Ergebnis;
use std::collections::{HashMap, HashSet};

const HOECHSTENS: usize = 26 * 26;
/// Ab so vielen Buchstaben zählt ein Wort auch mitten in anderen, etwa in `mustermann2020`.
const LANG: usize = 6;
const BEFEHL: &str = "\\private";

enum Teil {
    Leer,
    Zeichen(char),
    /// Alle Schreibweisen eines Umlauts, klein.
    Umlaut(&'static [&'static str]),
}

struct Muster {
    teile: Vec<Teil>,
    /// Kurzes Wort: nur für sich allein und großgeschrieben wie im Original.
    kurz: bool,
    gross: bool,
    laenge: usize,
}

const UMLAUTE: [(char, &[&str]); 12] = [
    ('ä', &["ä", "a\u{308}", "{\\\"{a}}", "{\\\"a}", "\\\"{a}", "\\\"a", "\"a", "ae"]),
    ('ö', &["ö", "o\u{308}", "{\\\"{o}}", "{\\\"o}", "\\\"{o}", "\\\"o", "\"o", "oe"]),
    ('ü', &["ü", "u\u{308}", "{\\\"{u}}", "{\\\"u}", "\\\"{u}", "\\\"u", "\"u", "ue"]),
    ('ß', &["ß", "{\\ss}", "\\ss{}", "\\ss ", "\"s", "ss"]),
    ('é', &["é", "e\u{301}", "{\\'{e}}", "{\\'e}", "\\'{e}", "\\'e", "e"]),
    ('è', &["è", "e\u{300}", "{\\`{e}}", "{\\`e}", "\\`{e}", "\\`e", "e"]),
    ('á', &["á", "a\u{301}", "{\\'{a}}", "{\\'a}", "\\'{a}", "\\'a", "a"]),
    ('ó', &["ó", "o\u{301}", "{\\'{o}}", "{\\'o}", "\\'{o}", "\\'o", "o"]),
    ('í', &["í", "i\u{301}", "{\\'{i}}", "{\\'i}", "\\'{i}", "\\'i", "\\'{\\i}", "i"]),
    ('ç', &["ç", "c\u{327}", "{\\c{c}}", "\\c{c}", "c"]),
    ('ñ', &["ñ", "n\u{303}", "{\\~{n}}", "{\\~n}", "\\~{n}", "\\~n", "n"]),
    ('ğ', &["ğ", "g\u{306}", "{\\u{g}}", "\\u{g}", "g"]),
];

fn klein(c: char) -> char {
    c.to_lowercase().next().unwrap_or(c)
}

/// Länge von `was` am Anfang von `text`, egal ob groß oder klein. `was` ist klein geschrieben.
fn beginnt(text: &str, was: &str) -> Option<usize> {
    let mut rest = text.chars();
    let mut n = 0;
    for w in was.chars() {
        let c = rest.next().filter(|c| klein(*c) == w)?;
        n += c.len_utf8();
    }
    Some(n)
}

/// Der Text, wie er zu lesen ist: ohne Befehle, mit echten Umlauten und einfachen Leerzeichen.
fn glatt(wert: &str) -> String {
    let mut t = String::new();
    let mut i = 0;
    'weiter: while i < wert.len() {
        let rest = &wert[i..];
        if rest.starts_with(['\\', '{', '"']) {
            for (zeichen, formen) in &UMLAUTE {
                for f in formen.iter().filter(|f| f.contains(['\\', '"'])) {
                    if let Some(n) = beginnt(rest, f) {
                        let gross = rest[..n].chars().any(char::is_uppercase);
                        t.extend(if gross { zeichen.to_uppercase().collect::<Vec<_>>() } else { vec![*zeichen] });
                        i += n;
                        continue 'weiter;
                    }
                }
            }
        }
        let c = rest.chars().next().unwrap();
        i += c.len_utf8();
        match c {
            '\\' => {
                let name: String = wert[i..].chars().take_while(char::is_ascii_alphabetic).collect();
                if name.is_empty() {
                    // `\\`, `\,` und Ähnliches trennen. `\_` und `\&` sind Zeichen.
                    match wert[i..].chars().next() {
                        Some(z @ ('_' | '&' | '%' | '#' | '$')) => t.push(z),
                        Some('-') | None => {}
                        Some('\\') => t.push('\n'),
                        Some(_) => t.push(' '),
                    }
                    i += wert[i..].chars().next().map_or(0, char::len_utf8);
                } else {
                    i += name.len();
                    t.push_str(if name == "and" { "\n" } else { " " });
                }
            }
            '{' | '}' => {}
            '~' => t.push(' '),
            _ => t.push(c),
        }
    }
    // Zeilen trennen Personen, alles andere ist ein Leerzeichen.
    t.split('\n').map(|z| z.split_whitespace().collect::<Vec<_>>().join(" ")).filter(|z| !z.is_empty()).collect::<Vec<_>>().join("\n")
}

const TITEL: [&str; 27] = [
    "prof", "dr", "pd", "priv", "dipl", "rer", "nat", "ing", "h", "c", "msc", "bsc", "m.sc", "b.sc", "m.a", "b.a", "m.eng", "b.eng", "ph.d", "phd", "phil", "med", "habil", "herr", "frau", "mr", "mrs",
];
const KEINE_PERSON: [&str; 24] = [
    "universit", "hochschule", "institut", "fakult", "facult", "lehrstuhl", "fachgebiet", "fachbereich", "gmbh", "department", "straße", "strasse", "abteilung", "technisch", "college", "school", "labor", "arbeit", "thesis",
    "bericht", "projekt", "analyse", "messung", "entwicklung",
];
const PARTIKEL: [&str; 14] = ["von", "van", "vom", "zu", "zur", "der", "den", "de", "del", "della", "di", "da", "la", "le"];

/// Vor- und Nachnamen, falls das ein Name ist. Sie stehen im Text oft auch einzeln.
fn namensteile(wert: &str) -> Vec<String> {
    let klein = wert.to_lowercase();
    if KEINE_PERSON.iter().any(|w| klein.contains(w)) || wert.contains('@') {
        return Vec::new();
    }
    let mut teile = Vec::new();
    for gruppe in wert.replace(" und ", "\n").replace(" and ", "\n").split(['\n', ';', '&', '/']) {
        let stuecke: Vec<&str> = gruppe.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
        // „Mustermann, Max“ ist eine Person, „Max Mustermann, Erika Muster“ sind zwei.
        let personen = if stuecke.iter().all(|s| !s.contains(' ')) { vec![stuecke.join(" ")] } else { stuecke.iter().map(|s| s.to_string()).collect() };
        for person in personen {
            let worte: Vec<&str> = person
                .split(' ')
                .filter(|w| {
                    let rein = w.trim_end_matches('.').to_lowercase();
                    !(TITEL.contains(&rein.as_str()) || (w.ends_with('.') && rein.chars().count() > 1))
                })
                .collect();
            let name = |w: &&str| w.chars().next().is_some_and(char::is_uppercase) && !w.chars().any(|c| c.is_ascii_digit());
            if !(1..=5).contains(&worte.len()) || !worte.iter().all(|w| name(w) || PARTIKEL.contains(w)) {
                continue;
            }
            for w in worte.iter().filter(|w| name(w)) {
                let einzeln = w.split('-').filter(|_| w.contains('-'));
                teile.extend(std::iter::once(*w).chain(einzeln).filter(|t| t.chars().filter(|c| c.is_alphabetic()).count() >= 3).map(str::to_owned));
            }
        }
    }
    teile
}

fn muster(wert: &str) -> Option<Muster> {
    let buchstaben = wert.chars().filter(|c| c.is_alphanumeric()).count();
    if buchstaben < 3 {
        return None;
    }
    let teile = wert
        .chars()
        .map(|c| match UMLAUTE.iter().find(|(u, _)| *u == klein(c)) {
            _ if c.is_whitespace() => Teil::Leer,
            Some((_, formen)) => Teil::Umlaut(formen),
            None => Teil::Zeichen(klein(c)),
        })
        .collect();
    Some(Muster {
        teile,
        kurz: buchstaben < LANG && wert.chars().all(char::is_alphabetic),
        gross: wert.chars().next().is_some_and(char::is_uppercase),
        laenge: wert.chars().count(),
    })
}

impl Muster {
    /// Ende des Treffers, der bei `i` beginnt.
    fn passt(&self, text: &str, i: usize) -> Option<usize> {
        let mut p = i;
        for (nr, teil) in self.teile.iter().enumerate() {
            if nr > 0 && text[p..].starts_with("\\-") {
                p += 2;
            }
            p += match teil {
                Teil::Zeichen(z) => text[p..].chars().next().filter(|c| klein(*c) == *z)?.len_utf8(),
                Teil::Umlaut(formen) => formen.iter().find_map(|f| beginnt(&text[p..], f))?,
                Teil::Leer => {
                    let ab = p;
                    loop {
                        let rest = &text[p..];
                        if rest.starts_with("\\ ") || rest.starts_with("\\,") {
                            p += 2;
                        } else if let Some(c) = rest.chars().next().filter(|c| c.is_whitespace() || *c == '~') {
                            p += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    let n = p - ab;
                    if n == 0 {
                        return None;
                    }
                    p = ab;
                    n
                }
            };
        }
        self.grenzen(text, i, p).then_some(p)
    }

    fn grenzen(&self, text: &str, von: usize, bis: usize) -> bool {
        let (davor, danach) = (text[..von].chars().next_back(), text[bis..].chars().next());
        let ziffer = |c: Option<char>| c.is_some_and(|c| c.is_ascii_digit());
        let treffer = &text[von..bis];
        if (treffer.starts_with(|c: char| c.is_ascii_digit()) && ziffer(davor)) || (treffer.ends_with(|c: char| c.is_ascii_digit()) && ziffer(danach)) {
            return false;
        }
        if !self.kurz {
            return true;
        }
        let buchstabe = |c: Option<char>| c.is_some_and(char::is_alphabetic);
        // „Kleins“ gehört dazu, „Kleingeld“ nicht.
        let genitiv = danach == Some('s') && !buchstabe(text[bis + 1..].chars().next());
        if buchstabe(davor) || (buchstabe(danach) && !genitiv) {
            return false;
        }
        if !self.gross || treffer.chars().next().is_some_and(char::is_uppercase) {
            return true;
        }
        // Klein nur in Adressen und Dateinamen wie max.klein@…
        let fest = |a: Option<char>, b: Option<char>| a.is_some_and(|c| ".-@".contains(c)) && b.is_some_and(char::is_alphanumeric);
        fest(davor, text[..von].chars().rev().nth(1)) || fest(danach, text[bis..].chars().nth(1))
    }
}

/// Stellen, die in `\private{…}` stehen, ohne Leerraum am Rand.
pub fn marken(text: &str) -> Vec<(usize, usize)> {
    let mut liste = Vec::new();
    let mut ab = 0;
    while let Some(n) = text[ab..].find(BEFEHL) {
        ab += n + BEFEHL.len();
        let luecke = text[ab..].len() - text[ab..].trim_start_matches([' ', '\t']).len();
        if !text[ab + luecke..].starts_with('{') {
            continue;
        }
        let von = ab + luecke + 1;
        let (mut tiefe, mut schutz) = (1, false);
        let ende = text[von..].char_indices().find_map(|(i, c)| {
            match c {
                _ if schutz => schutz = false,
                '\\' => schutz = true,
                '{' => tiefe += 1,
                '}' => tiefe -= 1,
                _ => {}
            }
            (tiefe == 0).then_some(von + i)
        });
        let Some(bis) = ende else { continue };
        ab = bis;
        let inhalt = &text[von..bis];
        // In einer Definition steht hier nur `#1`.
        if !inhalt.trim().is_empty() && !inhalt.trim().starts_with('#') {
            let links = inhalt.len() - inhalt.trim_start().len();
            liste.push((von + links, von + links + inhalt.trim().len()));
        }
    }
    liste
}

/// Steht die Marke im Titel? Dann sind ihre Wörter keine Namen.
fn im_titel(text: &str, von: usize) -> bool {
    let davor = text[..von].trim_end_matches([' ', '{', '\n']);
    let davor = davor.strip_suffix(BEFEHL).unwrap_or(davor).trim_end_matches([' ', '{', '\n']).to_lowercase();
    ["title", "titel", "thema", "subject"].iter().any(|t| davor.ends_with(t))
}

#[derive(Default)]
pub struct Zensor {
    wort: String,
    /// Die Nummer ist der Platzhalter. Ein Eintrag bleibt für immer, sonst ließe sich Altes nicht mehr einsetzen.
    formen: Vec<String>,
    nummern: HashMap<String, usize>,
    muster: Vec<Muster>,
    anfaenge: HashSet<char>,
    voll: bool,
}

impl Zensor {
    pub fn neu(wort: &str, formen: Vec<String>) -> Self {
        let nummern = formen.iter().enumerate().map(|(i, f)| (f.clone(), i)).collect();
        Self { wort: wort.into(), formen, nummern, ..Default::default() }
    }

    pub fn formen(&self) -> &[String] {
        &self.formen
    }

    /// Ein Wort, das im Projekt so noch nicht vorkommt.
    pub fn freies_wort(texte: &[&str]) -> &'static str {
        ["Privat", "Geheim", "Verdeckt", "Anonym"].into_iter().find(|w| !texte.iter().any(|t| stellen(t, w).next().is_some())).unwrap_or("TexwellPrivat")
    }

    /// Bestimmt, was ab jetzt ersetzt wird: alles in `\private{…}` und die Begriffe des Nutzers.
    pub fn lernen<'a>(&mut self, texte: impl Iterator<Item = &'a str>, begriffe: &[String]) {
        let mut werte = HashSet::new();
        let mut dazu = |wert: &str, name: bool| {
            let wert = glatt(wert);
            if name {
                werte.extend(namensteile(&wert));
            }
            if let Some((vorn, _)) = wert.split_once('@') {
                werte.insert(vorn.to_owned());
            }
            werte.insert(wert.replace('\n', " "));
        };
        for t in texte {
            for (von, bis) in marken(t) {
                dazu(&t[von..bis], !im_titel(t, von));
            }
        }
        begriffe.iter().for_each(|b| dazu(b, true));
        self.muster = werte.iter().filter_map(|w| muster(w)).collect();
        // Das Längste zuerst, sonst bliebe vom ganzen Namen ein Rest stehen.
        self.muster.sort_by_key(|m| std::cmp::Reverse(m.laenge));
        self.anfaenge = self
            .muster
            .iter()
            .flat_map(|m| match &m.teile[0] {
                Teil::Zeichen(c) => vec![*c],
                Teil::Umlaut(f) => f.iter().filter_map(|f| f.chars().next()).collect(),
                Teil::Leer => vec![],
            })
            .collect();
    }

    fn platzhalter(&mut self, form: &str) -> String {
        let nr = match self.nummern.get(form) {
            Some(nr) => *nr,
            None if self.formen.len() >= HOECHSTENS => {
                self.voll = true;
                0
            }
            None => {
                self.formen.push(form.into());
                self.nummern.insert(form.into(), self.formen.len() - 1);
                self.formen.len() - 1
            }
        };
        format!("{}{}{}", self.wort, (b'A' + (nr / 26) as u8) as char, (b'A' + (nr % 26) as u8) as char)
    }

    pub fn zu(&mut self, text: &str) -> Ergebnis<String> {
        let mut aus = String::with_capacity(text.len());
        let mut marken = marken(text).into_iter().peekable();
        let mut i = 0;
        while let Some(c) = text[i..].chars().next() {
            while marken.next_if(|m| m.0 < i).is_some() {}
            let marke = marken.next_if(|m| m.0 == i).map(|m| m.1);
            let bis = marke.or_else(|| self.anfaenge.contains(&klein(c)).then(|| self.muster.iter().find_map(|m| m.passt(text, i))).flatten());
            match bis {
                Some(bis) => {
                    let p = self.platzhalter(&text[i..bis]);
                    aus.push_str(&p);
                    i = bis;
                }
                None => {
                    aus.push(c);
                    i += c.len_utf8();
                }
            }
        }
        if self.voll { Err(format!("Im Projekt stehen mehr als {HOECHSTENS} verschiedene private Angaben. So viele kann Texwell nicht ersetzen.")) } else { Ok(aus) }
    }

    pub fn auf(&self, text: &str) -> String {
        self.einsetzen(text, |_, form| form.into())
    }

    /// Wie `auf`, aber beides bleibt erkennbar: was Claude geschrieben hat und was dahintersteckt.
    /// Die drei Zeichen gibt es in keiner Schrift, `marken.ts` in der Oberfläche liest sie.
    pub fn zeigen(&self, text: &str) -> String {
        let text = text.replace(['\u{e000}', '\u{e001}', '\u{e002}'], "");
        self.einsetzen(&text, |platz, form| format!("\u{e000}{platz}\u{e001}{}\u{e002}", form.split_whitespace().collect::<Vec<_>>().join(" ")))
    }

    fn einsetzen(&self, text: &str, wie: impl Fn(&str, &str) -> String) -> String {
        let mut aus = String::with_capacity(text.len());
        let mut ab = 0;
        for (von, nr) in stellen(text, &self.wort) {
            let Some(form) = self.formen.get(nr) else { continue };
            aus.push_str(&text[ab..von]);
            ab = von + self.wort.len() + 2;
            aus.push_str(&wie(&text[von..ab], form));
        }
        aus.push_str(&text[ab..]);
        aus
    }

    /// Ab hier könnte ein Platzhalter beginnen, dessen Rest erst mit dem nächsten Stück kommt.
    pub fn unfertig(&self, text: &str) -> usize {
        let laenge = self.wort.len() + 2;
        let ab = text.len().saturating_sub(laenge - 1);
        (ab..text.len())
            .filter(|i| text.is_char_boundary(*i))
            .find(|i| {
                let rest = &text[*i..];
                self.wort.starts_with(rest) || rest.strip_prefix(&self.wort).is_some_and(|r| r.len() < 2 && r.chars().all(|c| c.is_ascii_uppercase()))
            })
            .unwrap_or(text.len())
    }
}

/// Alle Platzhalter mit ihrer Nummer.
fn stellen<'a>(text: &'a str, wort: &'a str) -> impl Iterator<Item = (usize, usize)> + 'a {
    text.match_indices(wort).filter_map(move |(i, _)| {
        let [a @ b'A'..=b'Z', b @ b'A'..=b'Z'] = text.as_bytes().get(i + wort.len()..i + wort.len() + 2)? else { return None };
        Some((i, (a - b'A') as usize * 26 + (b - b'A') as usize))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn zensor(text: &str, begriffe: &[&str]) -> Zensor {
        let mut z = Zensor::neu("Privat", Vec::new());
        z.lernen([text].into_iter(), &begriffe.iter().map(|b| b.to_string()).collect::<Vec<_>>());
        z
    }

    /// Nichts davon darf übrig bleiben, und zurück muss genau der alte Text herauskommen.
    fn hin_und_zurueck(text: &str, begriffe: &[&str], weg: &[&str]) -> String {
        let mut z = zensor(text, begriffe);
        let zu = z.zu(text).unwrap();
        for w in weg {
            assert!(!zu.to_lowercase().contains(&w.to_lowercase()), "„{w}“ steht noch in: {zu}");
        }
        assert_eq!(z.auf(&zu), text);
        assert_eq!(z.zu(&z.auf(&zu)).unwrap(), zu, "noch mal dasselbe");
        zu
    }

    #[test]
    fn markiertes_verschwindet_ueberall() {
        let t = "\\author{\\private{Max Mustermann}}\nMatrikel \\private{ 4711042 }\nVon Max~Mustermann, Mustermanns Arbeit, Max\n  Mustermann, MUSTERMANN, 14711042, max.mustermann@uni.de, \\cite{mustermann2020}, \\input{kapitel/Mustermann_Text}";
        let zu = hin_und_zurueck(t, &[], &["mustermann", "max"]);
        assert!(zu.contains("\\author{\\private{PrivatAA}}") && zu.contains("\\private{ PrivatAB }"), "{zu}");
        assert!(zu.contains("14711042"), "Teil einer anderen Zahl: {zu}");
        assert!(zu.contains("s Arbeit") && zu.contains("2020}"), "{zu}");
    }

    #[test]
    fn umlaute_in_jeder_schreibweise() {
        hin_und_zurueck("\\private{Jörg Größmüller} J\\\"org Gr\\\"o\\ss{}m\\\"{u}ller Gr{\\\"o}{\\ss}m{\\\"u}ller groessmueller.pdf Größ\\-müller", &[], &["müller", "gr\\\"o", "groess", "gr{", "jörg", "j\\\"org"]);
        hin_und_zurueck("\\private{Ren\\'e M\\\"uller} René Müller", &[], &["müller", "ren"]);
    }

    #[test]
    fn titel_und_kurze_namen() {
        let t = "Betreuer: \\private{Prof. Dr.-Ing. Eva Klein}. Frau Klein, KLEIN, Kleins Buch. Ein kleiner Wert, klein und Kleingeld, x_klein. eva.klein@tu.de";
        let zu = hin_und_zurueck(t, &[], &["Frau Klein", "eva.", "Kleins"]);
        assert!(zu.contains("Ein kleiner Wert, klein und Kleingeld, x_klein."), "{zu}");
    }

    #[test]
    fn begriffe_ohne_marke() {
        hin_und_zurueck("Erika Geheim und Geheims Hund bei ACME-Werke\\_Nord", &["Geheim, Erika", "ACME-Werke"], &["erika", "geheim", "acme"]);
    }

    #[test]
    fn uni_und_titel_verlieren_ihre_woerter_nicht() {
        let t = "\\private{Technische Universität Musterstadt} \\title{\\private{Optische Wellen}} Optische Technik, Technische Daten, Wellen";
        let zu = hin_und_zurueck(t, &[], &["Musterstadt"]);
        assert!(zu.ends_with("Optische Technik, Technische Daten, Wellen"), "{zu}");
    }

    #[test]
    fn definition_und_kaputtes_bleiben() {
        for t in ["\\providecommand{\\private}[1]{#1}", "\\newcommand\\autor[1]{\\private{#1}}", "\\private{offen", "\\private{}", "\\privateXY{abc}"] {
            assert_eq!(zensor(t, &[]).zu(t).unwrap(), t);
        }
        hin_und_zurueck("\\private{a \\textbf{Geheimnis} \\} b} x", &[], &["geheimnis"]);
    }

    #[test]
    fn platzhalter_bleiben_gleich() {
        let t = "\\private{Musterfrau}";
        let mut z = zensor(t, &[]);
        z.zu(t).unwrap();
        let mut spaeter = Zensor::neu("Privat", z.formen().to_vec());
        spaeter.lernen(["\\private{Anderes} \\private{Musterfrau}"].into_iter(), &[]);
        assert_eq!(spaeter.zu("\\private{Anderes} Musterfrau").unwrap(), "\\private{PrivatAB} PrivatAA");
        assert_eq!(spaeter.auf("PrivatAAs PrivatZZ Privat PrivatA"), "Musterfraus PrivatZZ Privat PrivatA");
    }

    #[test]
    fn stueckweise_text() {
        let z = zensor("x", &[]);
        for (t, ab) in [("Hallo Pri", 6), ("Hallo PrivatA", 6), ("Hallo PrivatAA", 14), ("Hallo", 5), ("Priva t", 7), ("", 0), ("üP", 2)] {
            assert_eq!(z.unfertig(t), ab, "{t}");
        }
    }

    #[test]
    fn freies_wort_weicht_aus() {
        assert_eq!(Zensor::freies_wort(&["Privat ist gut"]), "Privat");
        assert_eq!(Zensor::freies_wort(&["PrivatAB"]), "Geheim");
    }
}
