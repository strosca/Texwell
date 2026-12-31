//! Schreibt aus dem Dokument, das Pandoc zerlegt hat (JSON), eigenes LaTeX.
//! Pandocs eigene LaTeX-Ausgabe ist zum Weiterschreiben ungeeignet: zu viele Hilfsbefehle, Nummern als fester Text.

use super::zeichen::{Schrift, kurzname};
use serde_json::{Value, json};
use std::collections::{BTreeSet, HashMap, HashSet};

/// Ab hier bekommt jede Überschrift 1 eine eigene Datei.
const KAPITEL_AB_WOERTERN: usize = 2500;
const KAPITEL_AB: usize = 3;
/// Mehr Zeilen passen nicht sicher auf eine Seite.
const LANGE_TABELLE: usize = 30;
/// Steht vor Zeilen, die nicht eingerückt werden dürfen.
const FEST: char = '\u{1}';

pub struct Bildwunsch<'a> {
    /// Pfad in der Word-Datei.
    pub quelle: &'a str,
    pub name: String,
    pub zoll: Option<(f64, f64)>,
}
/// Legt ein Bild ab und nennt seinen Pfad im Projekt.
pub type Bildholer<'a> = dyn FnMut(&Bildwunsch) -> Option<String> + 'a;

pub struct Vorgaben {
    /// Name für `babel`.
    pub sprache: String,
    /// Breite des Textes in Word, in Zoll.
    pub textbreite: f64,
    /// Word nummeriert die Überschriften.
    pub nummern: bool,
    pub titel: Option<String>,
    pub autor: Option<String>,
}

pub struct Fertig {
    pub dateien: Vec<(String, String)>,
    pub fremd: BTreeSet<char>,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
enum Art {
    Bild,
    Tabelle,
    Gleichung,
    Abschnitt,
    Stelle,
}

#[derive(Clone)]
struct Marke {
    label: String,
    art: Art,
    nummer: bool,
}

struct Schreiber<'a, 'b> {
    v: &'a Vorgaben,
    bild: &'a mut Bildholer<'b>,
    schrift: Schrift,
    /// Aus dem ersten Durchgang: wohin Verweise zeigen und welche Ziele gebraucht werden.
    marken: HashMap<String, Marke>,
    /// Nummern aus den Beschriftungen in Word. `None`: doppelt vergeben.
    nummern: HashMap<(Art, String), Option<String>>,
    gebraucht: HashSet<String>,
    neue_marken: HashMap<String, Marke>,
    neue_nummern: HashMap<(Art, String), Option<String>>,
    labels: HashSet<String>,
    pakete: BTreeSet<&'static str>,
    kapitel: bool,
    nummeriert: bool,
    getippt: bool,
    ebene_ab: u64,
    abschnitt: String,
    davor: Option<char>,
    zelle: usize,
    listen: usize,
    /// In Tabellen und Beschriftungen gehen Fußnoten nur getrennt vom Zeichen.
    noten: Option<Vec<String>>,
}

fn art(v: &Value) -> &str {
    v["t"].as_str().unwrap_or("")
}
fn liste(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}
fn stil(attr: &Value) -> String {
    liste(&attr[2]).iter().find(|p| p[0] == "custom-style").and_then(|p| p[1].as_str()).unwrap_or("").to_lowercase()
}

/// Der reine Text, ohne Fußnoten.
pub fn klartext(v: &[Value]) -> String {
    let mut aus = String::new();
    for i in v {
        match art(i) {
            "Str" => aus.push_str(i["c"].as_str().unwrap_or("")),
            "Space" | "SoftBreak" | "LineBreak" => aus.push(' '),
            "Code" | "Math" => aus.push_str(i["c"][1].as_str().unwrap_or("")),
            "Emph" | "Strong" | "Underline" | "Strikeout" | "Superscript" | "Subscript" | "SmallCaps" => aus.push_str(&klartext(liste(&i["c"]))),
            "Quoted" | "Cite" | "Span" | "Link" => aus.push_str(&klartext(liste(&i["c"][1]))),
            _ => {}
        }
    }
    aus
}

/// Nimmt vorn `n` Zeichen weg, auch über Fettes und Kursives hinweg.
fn streichen(v: &[Value], n: &mut usize) -> Vec<Value> {
    let mut aus = Vec::new();
    for i in v {
        if *n == 0 {
            aus.push(i.clone());
            continue;
        }
        let mut neu = i.clone();
        match art(i) {
            "Str" => {
                let s = i["c"].as_str().unwrap_or("");
                let weg = (*n).min(s.chars().count());
                *n -= weg;
                let rest: String = s.chars().skip(weg).collect();
                if !rest.is_empty() {
                    aus.push(json!({ "t": "Str", "c": rest }));
                }
                continue;
            }
            "Space" | "SoftBreak" | "LineBreak" => {
                *n -= 1;
                continue;
            }
            "Emph" | "Strong" | "Underline" | "Strikeout" | "Superscript" | "Subscript" | "SmallCaps" => neu["c"] = streichen(liste(&i["c"]), n).into(),
            "Span" | "Link" => neu["c"][1] = streichen(liste(&i["c"][1]), n).into(),
            _ => {}
        }
        aus.push(neu);
    }
    aus
}

/// `3`, `2.1`, `A-4` am Anfang des Textes.
fn nummer(text: &str) -> &str {
    let z = text.as_bytes();
    let mut i = usize::from(z.len() > 1 && z[0].is_ascii_uppercase() && matches!(z[1], b'.' | b'-' | b'0'..=b'9'));
    if i == 1 && matches!(z[1], b'.' | b'-') {
        i = 2;
    }
    let mut ende = 0;
    while i < z.len() && z[i].is_ascii_digit() {
        while i < z.len() && z[i].is_ascii_digit() {
            i += 1;
        }
        ende = i;
        if i < z.len() && matches!(z[i], b'.' | b'-') {
            i += 1;
        }
    }
    &text[..ende]
}

const WOERTER: [(&str, Art); 17] = [
    ("Abbildung", Art::Bild), ("Abb.", Art::Bild), ("Bild", Art::Bild), ("Grafik", Art::Bild), ("Diagramm", Art::Bild), ("Figure", Art::Bild), ("Fig.", Art::Bild),
    ("Tabelle", Art::Tabelle), ("Tab.", Art::Tabelle), ("Table", Art::Tabelle),
    ("Gleichung", Art::Gleichung), ("Gl.", Art::Gleichung), ("Formel", Art::Gleichung), ("Equation", Art::Gleichung), ("Eq.", Art::Gleichung),
    ("Schaubild", Art::Bild), ("Foto", Art::Bild),
];

struct Vorsatz {
    art: Art,
    nummer: String,
    /// So viele Zeichen gehören zur Nummer und nicht zum Text.
    laenge: usize,
    /// Danach steht ein Satzzeichen oder nichts. „Tabelle 1 zeigt …“ ist dagegen ein Satz.
    deutlich: bool,
}

/// Erkennt „Abbildung 3: “ am Anfang einer Beschriftung. LaTeX nummeriert selbst.
fn vorsatz(text: &str) -> Option<Vorsatz> {
    let anfang = text.len() - text.trim_start().len();
    let t = &text[anfang..];
    let (wort, art) = WOERTER.iter().find(|(w, _)| t.starts_with(w))?;
    let rest = &t[wort.len()..];
    let nr_text = rest.trim_start_matches([' ', '\u{a0}']);
    let nr = nummer(nr_text);
    if nr.is_empty() || nr_text.len() == rest.len() {
        return None;
    }
    let danach = &nr_text[nr.len()..];
    let ohne = danach.trim_start_matches([' ', '\u{a0}', ':', '.', '–', '—', '-', '|']);
    let zeichen = danach[..danach.len() - ohne.len()].trim();
    Some(Vorsatz { art: *art, nummer: nr.into(), laenge: text[..text.len() - ohne.len()].chars().count(), deutlich: ohne.is_empty() || !zeichen.is_empty() })
}

fn leer(v: &[Value]) -> bool {
    v.iter().all(|i| match art(i) {
        "Space" | "SoftBreak" | "LineBreak" => true,
        "Str" => i["c"].as_str().unwrap_or("").trim_matches(|c: char| c.is_whitespace() || c == '\u{200b}').is_empty(),
        "Span" | "Link" => leer(liste(&i["c"][1])),
        "Emph" | "Strong" | "Underline" | "Strikeout" | "Superscript" | "Subscript" | "SmallCaps" => leer(liste(&i["c"])),
        _ => false,
    })
}

fn bilder<'v>(v: &'v [Value], aus: &mut Vec<&'v Value>) {
    for i in v {
        match art(i) {
            "Image" => aus.push(i),
            "Span" | "Link" => bilder(liste(&i["c"][1]), aus),
            "Emph" | "Strong" | "Underline" => bilder(liste(&i["c"]), aus),
            _ => {}
        }
    }
}

/// Absatz, der nur aus Bildern besteht.
fn nur_bilder(b: &Value) -> bool {
    let mut da = Vec::new();
    matches!(art(b), "Para" | "Plain") && {
        bilder(liste(&b["c"]), &mut da);
        !da.is_empty() && klartext(liste(&b["c"])).trim().is_empty()
    }
}

/// Lesezeichen aus Word, auf die Querverweise zeigen.
fn anker(v: &[Value], aus: &mut Vec<String>) {
    for i in v {
        match art(i) {
            "Span" | "Link" => {
                aus.extend(i["c"][0][0].as_str().filter(|s| !s.is_empty()).map(String::from));
                anker(liste(&i["c"][1]), aus);
            }
            "Emph" | "Strong" | "Underline" => anker(liste(&i["c"]), aus),
            _ => {}
        }
    }
}

/// Alle Absätze hintereinander, etwa für eine Beschriftung.
fn zeilen(bloecke: &[Value]) -> Vec<Value> {
    let mut aus: Vec<Value> = Vec::new();
    for b in bloecke {
        let neu = match art(b) {
            "Para" | "Plain" => liste(&b["c"]).to_vec(),
            "Div" => zeilen(liste(&b["c"][1])),
            _ => continue,
        };
        if !aus.is_empty() && !neu.is_empty() {
            aus.push(json!({ "t": "Space" }));
        }
        aus.extend(neu);
    }
    aus
}

fn zellen(tabelle: &Value) -> Vec<&[Value]> {
    let c = &tabelle["c"];
    let kopf = liste(&c[3][1]).iter();
    let rumpf = liste(&c[4]).iter().flat_map(|b| liste(&b[2]).iter().chain(liste(&b[3])));
    kopf.chain(rumpf).chain(liste(&c[5][1])).map(|z| liste(&z[1])).collect()
}

/// Formel, Nummer und Lesezeichen aus einem Absatz, in dem sonst nichts steht.
fn formel(v: &[Value]) -> Option<(String, Option<String>, Vec<String>)> {
    let mut formeln = Vec::new();
    let mut text = Vec::new();
    for i in v {
        if art(i) == "Math" { formeln.push(i["c"][1].as_str()?) } else { text.push(i.clone()) }
    }
    let [tex] = formeln[..] else { return None };
    let mut ids = Vec::new();
    anker(v, &mut ids);
    let text = klartext(&text);
    let mut nr = match text.trim() {
        "" => None,
        t => {
            let innen = t.strip_prefix('(')?.strip_suffix(')')?.trim();
            let innen = innen.strip_prefix("Gl.").unwrap_or(innen).trim();
            Some(Some(innen.to_string()).filter(|n| !n.is_empty() && nummer(n) == n)?)
        }
    };
    // In Word steht hinter # die Nummer am rechten Rand.
    let mut tex = tex.to_string();
    if let Some(i) = tex.find("\\#") {
        let huelle = tex.strip_prefix("\\begin{array}{r}").and_then(|t| t.strip_suffix("\\end{array}")).filter(|t| !t.contains("\\\\"));
        let innen = huelle.map_or_else(|| tex.clone(), |t| t.trim().to_string());
        let stelle = if huelle.is_some() { innen.find("\\#").unwrap_or(0) } else { i };
        let hinten: String = innen[stelle + 2..].replace("\\left", "").replace("\\right", "").chars().filter(|c| !c.is_whitespace() && !"(){}".contains(*c)).collect();
        if !hinten.is_empty() && nummer(&hinten) == hinten {
            nr = Some(hinten);
            tex = innen[..stelle].trim().into();
        }
    }
    Some((tex, nr, ids))
}

/// Viele setzen die Nummer einer Formel mit einer unsichtbaren Tabelle an den Rand.
fn formeltabelle(t: &Value) -> Option<Vec<Value>> {
    let aus: Option<Vec<Value>> = zellen(t)
        .iter()
        .map(|z| {
            let alles: Vec<Value> = z.iter().flat_map(|c| zeilen(liste(&c[4]))).collect();
            let nur_absaetze = z.iter().all(|c| liste(&c[4]).iter().all(|b| matches!(art(b), "Para" | "Plain" | "Div")));
            formel(&alles).filter(|_| nur_absaetze).map(|(tex, nr, ids)| json!({ "t": "Formel", "c": [tex, nr, ids] }))
        })
        .collect();
    aus.filter(|a| !a.is_empty())
}

fn woerter(v: &Value) -> usize {
    match v {
        Value::Array(a) => a.iter().map(woerter).sum(),
        Value::Object(o) if v["t"] == "Str" => usize::from(o["c"].as_str().is_some_and(|s| s.chars().any(char::is_alphabetic))),
        Value::Object(o) => o.values().map(woerter).sum(),
        _ => 0,
    }
}

fn einruecken(text: &str) -> String {
    text.lines().map(|z| if z.is_empty() || z.starts_with(FEST) { z.to_string() } else { format!("  {z}") }).collect::<Vec<_>>().join("\n")
}

/// Eine eckige Klammer oder ein Stern gälte nach `\\` und `\item` als Teil des Befehls.
fn schuetzen(text: String) -> String {
    if text.starts_with(['[', '*']) { format!("{{}}{text}") } else { text }
}

fn adresse(url: &str) -> String {
    let mut aus = String::new();
    for b in url.bytes() {
        match b {
            b'%' | b'#' | b'&' => aus.extend(['\\', b as char]),
            b'!'..=b'~' if !b"\\{}^\"<>`|".contains(&b) => aus.push(b as char),
            _ => aus.push_str(&format!("\\%{b:02X}")),
        }
    }
    aus
}

impl Schreiber<'_, '_> {
    fn text(&mut self, t: &str) -> String {
        let mut aus = String::new();
        let mut rest = t;
        // Von Hand getippte Verweise wie „Abbildung 3“ stimmen sonst nicht mehr, sobald LaTeX nummeriert.
        while !self.schrift.kopf {
            let fund = rest.char_indices().filter(|(i, _)| rest[..*i].chars().next_back().is_none_or(|c| !c.is_alphanumeric())).find_map(|(i, _)| {
                let (wort, a) = WOERTER.iter().find(|(w, _)| rest[i..].starts_with(w))?;
                let hinter = &rest[i + wort.len()..];
                let nr = hinter.strip_prefix([' ', '\u{a0}'])?;
                let klammer = *a == Art::Gleichung && nr.starts_with('(');
                let zahl = nummer(&nr[usize::from(klammer)..]);
                let label = self.nummern.get(&(*a, zahl.to_string()))?.clone()?;
                let ende = rest.len() - nr.len() + zahl.len() + 2 * usize::from(klammer);
                (!klammer || rest[..ende].ends_with(')')).then_some((i + wort.len(), ende, label, klammer))
            });
            let Some((wort, ende, label, klammer)) = fund else { break };
            aus.push_str(&self.schrift.text(&rest[..wort], &mut self.davor));
            aus.push_str(&format!("~\\{}{{{label}}}", if klammer { "eqref" } else { "ref" }));
            self.davor = Some('1');
            rest = &rest[ende..];
        }
        aus + &self.schrift.text(rest, &mut self.davor)
    }

    fn umhuellt(&mut self, befehl: &str, v: &Value) -> String {
        let innen = self.inline(liste(v));
        let kern = innen.trim();
        if kern.is_empty() {
            return innen;
        }
        let (vorn, hinten) = (innen.len() - innen.trim_start().len(), innen.trim_end().len());
        format!("{}\\{befehl}{{{kern}}}{}", &innen[..vorn], &innen[hinten..])
    }

    fn inline(&mut self, v: &[Value]) -> String {
        let mut aus = String::new();
        let mut lauf = String::new();
        for (n, i) in v.iter().enumerate() {
            match art(i) {
                "Str" => lauf.push_str(i["c"].as_str().unwrap_or("")),
                "Space" | "SoftBreak" => lauf.push(' '),
                _ => {}
            }
            let weiter = v.get(n + 1).is_some_and(|n| matches!(art(n), "Str" | "Space" | "SoftBreak"));
            if matches!(art(i), "Str" | "Space" | "SoftBreak") {
                if !weiter {
                    let text = self.text(&std::mem::take(&mut lauf));
                    let nach_umbruch = aus.ends_with("\\\\\n") || aus.ends_with("\\newline ");
                    aus.push_str(&if nach_umbruch { schuetzen(text.trim_start().into()) } else { text });
                }
                continue;
            }
            let c = &i["c"];
            let neu = match art(i) {
                "Emph" => self.umhuellt("emph", c),
                "Strong" => self.umhuellt("textbf", c),
                "SmallCaps" => self.umhuellt("textsc", c),
                "Superscript" => self.umhuellt("textsuperscript", c),
                "Subscript" => self.umhuellt("textsubscript", c),
                "Underline" | "Strikeout" => {
                    self.pakete.insert("ulem");
                    self.umhuellt(if art(i) == "Underline" { "uline" } else { "sout" }, c)
                }
                "Quoted" => {
                    let innen = self.inline(liste(&c[1]));
                    let (a, z) = match (c[0]["t"] == "DoubleQuote", self.schrift.deutsch) { (true, true) => ("„", "“"), (true, false) => ("“", "”"), (false, true) => ("‚", "‘"), _ => ("‘", "’") };
                    format!("{a}{innen}{z}")
                }
                "Cite" => self.inline(liste(&c[1])),
                "Code" => {
                    let t = self.schrift.text(c[1].as_str().unwrap_or(""), &mut Some('x'));
                    format!("\\texttt{{{t}}}")
                }
                "LineBreak" if self.schrift.kopf => " ".into(),
                "LineBreak" if self.zelle > 0 => "\\newline ".into(),
                "LineBreak" => "\\\\\n".into(),
                "Math" => self.formel_im_text(c),
                "Link" => self.link(c),
                "Image" if self.schrift.kopf => String::new(),
                "Image" => self.einbinden(i, ""),
                "Note" => self.fussnote(liste(c)),
                "Span" => {
                    let id = c[0][0].as_str().unwrap_or("");
                    self.stelle(id) + &self.inline(liste(&c[1]))
                }
                _ => String::new(),
            };
            if matches!(art(i), "LineBreak") {
                aus.truncate(aus.trim_end_matches(' ').len());
                self.davor = None;
            } else if !neu.is_empty() && art(i) != "Note" {
                self.davor = self.davor.filter(|d| !d.is_whitespace()).or(Some('x'));
            }
            if (neu.starts_with("\\ref{") || neu.starts_with("\\eqref{")) && aus.ends_with(' ') {
                aus.pop();
                aus.push('~');
            }
            aus.push_str(&neu);
        }
        aus
    }

    /// Ziel eines Verweises mitten im Text.
    fn stelle(&mut self, id: &str) -> String {
        if id.is_empty() || self.schrift.kopf || self.neue_marken.contains_key(id) {
            return String::new();
        }
        let (label, genannt) = self.merken(&[id.to_string()], Art::Stelle, "", false);
        if genannt { format!("\\phantomsection\\label{{{label}}}") } else { String::new() }
    }

    fn formel_im_text(&mut self, c: &Value) -> String {
        let tex = self.schrift.formel(c[1].as_str().unwrap_or(""));
        let tex = tex.trim();
        if tex.is_empty() {
            return String::new();
        }
        if c[0]["t"] == "DisplayMath" && self.zelle == 0 && !self.schrift.kopf {
            return format!("\n\\[\n{}\n\\]\n", einruecken(tex));
        }
        if self.schrift.kopf {
            let klar: String = tex.chars().filter(|c| !"\\{}$^_&%#~".contains(*c)).collect();
            return format!("\\texorpdfstring{{${tex}$}}{{{klar}}}");
        }
        format!("${tex}$")
    }

    fn link(&mut self, c: &Value) -> String {
        let ziel = c[2][0].as_str().unwrap_or("");
        let klar = klartext(liste(&c[1])).trim().to_string();
        let Some(id) = ziel.strip_prefix('#') else {
            let innen = self.inline(liste(&c[1]));
            let auto = klar == ziel || ziel.strip_prefix("mailto:") == Some(&klar);
            if self.schrift.kopf || !["http://", "https://", "mailto:"].iter().any(|p| ziel.to_lowercase().starts_with(p)) || innen.trim().is_empty() {
                return innen;
            }
            if auto && !ziel.starts_with("mailto:") && ziel.bytes().all(|b| b.is_ascii_graphic() && !b"%#&\\{}^\"<>`|".contains(&b)) {
                return format!("\\url{{{ziel}}}");
            }
            return format!("\\href{{{}}}{{{innen}}}", adresse(ziel));
        };
        self.gebraucht.insert(id.into());
        let Some(m) = self.marken.get(id).cloned().filter(|_| !self.schrift.kopf) else { return self.inline(liste(&c[1])) };
        let ohne_klammer = klar.trim_end_matches(')');
        let zahl_ab = ohne_klammer.rfind([' ', '\u{a0}', '(']).map_or(0, |i| i + ohne_klammer[i..].chars().next().map_or(1, char::len_utf8));
        let zahl = &ohne_klammer[zahl_ab..];
        if !m.nummer || zahl.is_empty() || nummer(zahl.trim_end_matches('.')) != zahl.trim_end_matches('.') {
            let innen = self.inline(liste(&c[1]));
            return if innen.trim().is_empty() { innen } else { format!("\\hyperref[{}]{{{innen}}}", m.label) };
        }
        let vorn = klar[..zahl_ab].trim_end_matches(['(', ' ', '\u{a0}']);
        let befehl = if m.art == Art::Gleichung && klar.ends_with(')') { "eqref" } else { "ref" };
        let text = self.schrift.text(vorn, &mut self.davor);
        self.davor = Some('1');
        format!("{text}{}\\{befehl}{{{}}}", if vorn.is_empty() { "" } else { "~" }, m.label)
    }

    fn fussnote(&mut self, v: &[Value]) -> String {
        if self.schrift.kopf {
            return String::new();
        }
        let (davor, zelle, noten) = (self.davor.take(), std::mem::take(&mut self.zelle), self.noten.take());
        let text = self.bloecke(v).join("\n\n").replace("\n\n", "\\par ").trim().to_string();
        (self.davor, self.zelle, self.noten) = (davor, zelle, noten);
        match &mut self.noten {
            _ if text.is_empty() => String::new(),
            Some(n) => {
                n.push(text);
                "\\footnotemark{}".into()
            }
            None => format!("\\footnote{{{text}}}"),
        }
    }

    /// Führt etwas aus, in dem Fußnoten nicht direkt gehen, und nennt sie danach.
    fn mit_noten<T>(&mut self, tun: impl FnOnce(&mut Self) -> T) -> (T, String) {
        if self.noten.is_some() {
            return (tun(self), String::new());
        }
        self.noten = Some(Vec::new());
        let e = tun(self);
        let noten = self.noten.take().unwrap_or_default();
        let mut aus = String::new();
        if noten.len() > 1 {
            aus.push_str(&format!("\n\\addtocounter{{footnote}}{{-{}}}", noten.len() - 1));
        }
        for (i, n) in noten.iter().enumerate() {
            aus.push_str(&format!("{}\n\\footnotetext{{{n}}}", if i > 0 { "\n\\stepcounter{footnote}" } else { "" }));
        }
        (e, aus)
    }

    /// Merkt sich ein Ziel. Nennt sein Label und ob jemand darauf verweist.
    fn merken(&mut self, ids: &[String], art: Art, name: &str, nummer: bool) -> (String, bool) {
        let vorn = match art { Art::Bild => "fig", Art::Tabelle => "tab", Art::Gleichung => "eq", Art::Abschnitt => "sec", Art::Stelle => "stelle" };
        let label = (1..)
            .map(|n| match (name, n) { ("", n) => format!("{vorn}:{n}"), (name, 1) => format!("{vorn}:{name}"), (name, n) => format!("{vorn}:{name}-{n}") })
            .find(|l| !self.labels.contains(l))
            .unwrap_or_default();
        self.labels.insert(label.clone());
        for id in ids {
            self.neue_marken.insert(id.clone(), Marke { label: label.clone(), art, nummer });
        }
        (label, ids.iter().any(|id| self.gebraucht.contains(id)))
    }

    fn beschriftung(&mut self, v: &[Value], art: Art) -> (String, String) {
        let klar = klartext(v);
        let mut ids = Vec::new();
        anker(v, &mut ids);
        let vorn = vorsatz(&klar);
        let mut weg = vorn.as_ref().map_or(0, |p| p.laenge);
        let text = streichen(v, &mut weg);
        let name = kurzname(&klartext(&text));
        self.davor = None;
        let kurz = text.iter().any(art_note).then(|| {
            self.schrift.kopf = true;
            let k = self.inline(&text);
            self.schrift.kopf = false;
            self.davor = None;
            k.trim().to_string()
        });
        // Vor dem Schreiben, damit die Lesezeichen im Text kein zweites Ziel bekommen.
        let (label, _) = self.merken(&ids, art, &name, true);
        let zelle = std::mem::replace(&mut self.zelle, 0);
        let lang = self.inline(&text).replace("\\\\\n", " ").trim().to_string();
        self.zelle = zelle;
        if let Some(p) = vorn {
            self.neue_nummern.entry((p.art, p.nummer)).and_modify(|n| *n = None).or_insert(Some(label.clone()));
        }
        let kurz = kurz.map_or(String::new(), |k| format!("[{{{k}}}]"));
        (format!("\\caption{kurz}{{{lang}}}"), format!("\n\\label{{{label}}}"))
    }

    fn einbinden(&mut self, i: &Value, name: &str) -> String {
        let c = &i["c"];
        let mass = |was: &str| {
            let t = liste(&c[0][2]).iter().find(|p| p[0] == was)?[1].as_str()?;
            let zahl: f64 = t.trim_end_matches(|c: char| c.is_ascii_alphabetic() || c == '%').parse().ok()?;
            let zoll = match t { _ if t.ends_with("in") => 1.0, _ if t.ends_with("cm") => 1.0 / 2.54, _ if t.ends_with("px") => 1.0 / 96.0, _ => return None };
            Some(zahl * zoll).filter(|z| *z > 0.0)
        };
        let zoll = mass("width").zip(mass("height"));
        let alt = klartext(liste(&c[1]));
        // Word beschreibt Bilder selbst: „Ein Bild, das Text enthält“. Das ist kein Name.
        let brauchbar = |t: &&str| !t.is_empty() && !t.starts_with("ein-bild-das") && !t.contains("automatisch") && !t.contains("generated");
        let (kurz_alt, abschnitt) = (kurzname(&alt), self.abschnitt.clone());
        let name = [name, &kurz_alt, &abschnitt].into_iter().find(brauchbar).unwrap_or("bild").to_string();
        let quelle = c[2][0].as_str().unwrap_or("").to_string();
        match (self.bild)(&Bildwunsch { quelle: &quelle, name, zoll }) {
            Some(pfad) => {
                let anteil = (zoll.map_or(1.0, |z| z.0 / self.v.textbreite) * 20.0).round() / 20.0;
                let breite = match anteil {
                    a if a >= 1.0 => if self.zelle > 0 { "\\linewidth".into() } else { "\\textwidth".into() },
                    a if a < 0.1 => format!("{:.1}cm", zoll.map_or(1.0, |z| z.0 * 2.54).max(0.2)),
                    a => format!("{a}\\textwidth"),
                };
                format!("\\includegraphics[width={breite}]{{{pfad}}}")
            }
            None => "\\fbox{Hier fehlt ein Bild aus der Word-Datei}".into(),
        }
    }

    fn abbildung(&mut self, inhalt: &[Value], unterschrift: Option<&[Value]>) -> String {
        let mut alle = Vec::new();
        bilder(inhalt, &mut alle);
        let name = unterschrift.map_or(String::new(), |u| {
            let klar = klartext(u);
            let weg = vorsatz(&klar).map_or(0, |p| p.laenge);
            kurzname(&klar.chars().skip(weg).collect::<String>())
        });
        let zeilen: Vec<String> = alle.iter().map(|b| self.einbinden(b, &name)).collect();
        let zeilen = zeilen.join(if self.zelle > 0 { " " } else { "\\hfill\n" });
        if self.zelle > 0 {
            let unter = unterschrift.map_or(String::new(), |u| format!("\\newline {}", self.inline(u)));
            return zeilen + &unter;
        }
        let Some(u) = unterschrift.filter(|u| !leer(u)) else { return format!("\\begin{{center}}\n{}\n\\end{{center}}", einruecken(&zeilen)) };
        let ((text, label), noten) = self.mit_noten(|s| s.beschriftung(u, Art::Bild));
        format!("\\begin{{figure}}[htbp]\n{}\n\\end{{figure}}{noten}", einruecken(&format!("\\centering\n{zeilen}\n{text}{label}")))
    }

    /// Ordnet, was in Word nur nebeneinander steht: Bild und Beschriftung, Formel und Nummer, Verzeichnisse.
    fn glaetten(&self, v: &[Value], stil_davor: &str) -> Vec<Value> {
        let mut aus: Vec<Value> = Vec::new();
        for b in v {
            let c = &b["c"];
            match art(b) {
                "Div" => {
                    let s = stil(&c[0]);
                    let verzeichnis = if s.starts_with("toc ") && !s.contains("heading") { "toc" } else if s == "table of figures" { "lof" } else { "" };
                    if verzeichnis.is_empty() {
                        aus.extend(self.glaetten(liste(&c[1]), if s.is_empty() { stil_davor } else { &s }));
                        continue;
                    }
                    let tabellen = klartext(&zeilen(liste(&c[1]))).trim_start().starts_with("Tab");
                    let art_v = if verzeichnis == "lof" && tabellen { "lot" } else { verzeichnis };
                    if aus.last().is_some_and(|l| art(l) == "Verzeichnis" && l["c"] == art_v) {
                        continue;
                    }
                    // Die Überschrift dazu schreibt LaTeX selbst.
                    let kopf = aus.last().map(|l| klartext(liste(if art(l) == "Header" { &l["c"][2] } else { &l["c"] })).trim().to_lowercase());
                    if kopf.is_some_and(|k| ["inhaltsverzeichnis", "inhalt", "contents", "table of contents", "abbildungsverzeichnis", "tabellenverzeichnis", "list of figures", "list of tables"].contains(&k.trim_end_matches(':'))) {
                        aus.pop();
                    }
                    aus.push(json!({ "t": "Verzeichnis", "c": art_v }));
                }
                "Para" | "Plain" => {
                    let i = liste(c);
                    let mut ids = Vec::new();
                    anker(i, &mut ids);
                    if leer(i) && !ids.iter().any(|id| self.gebraucht.contains(id)) {
                        continue;
                    }
                    let quelltext = ["code", "quelltext", "listing"].iter().any(|w| stil_davor.contains(w));
                    if quelltext {
                        let text = klartext(i);
                        match aus.last_mut().filter(|l| art(l) == "CodeBlock") {
                            Some(l) => l["c"][1] = format!("{}\n{text}", l["c"][1].as_str().unwrap_or("")).into(),
                            None => aus.push(json!({ "t": "CodeBlock", "c": [["", [], []], text] })),
                        }
                    } else if matches!(stil_davor, "caption" | "beschriftung") && !nur_bilder(b) {
                        aus.push(json!({ "t": "Unterschrift", "c": i }));
                    } else if let Some((tex, nr, ids)) = formel(i).filter(|_| self.zelle == 0) {
                        aus.push(json!({ "t": "Formel", "c": [tex, nr, ids] }));
                    } else {
                        aus.push(json!({ "t": "Para", "c": i }));
                    }
                }
                "Figure" => {
                    let innen = zeilen(liste(&c[2]));
                    aus.push(json!({ "t": "Abbildung", "c": [innen, zeilen(liste(&c[1][1]))] }));
                }
                "Table" => {
                    let z = zellen(b);
                    if let Some(f) = formeltabelle(b) {
                        aus.extend(f);
                    } else if let [[zelle]] = z[..] && liste(&c[1][1]).is_empty() {
                        aus.extend(self.glaetten(liste(&zelle[4]), ""));
                    } else {
                        aus.push(json!({ "t": "Tabelle", "c": [b, zeilen(liste(&c[1][1]))] }));
                    }
                }
                "BlockQuote" => {
                    // Word-Dateien rücken oft Bilder und Listen ein. Das ist kein Zitat.
                    let innen = self.glaetten(liste(c), stil_davor);
                    if innen.iter().any(|b| art(b) == "Para" && !nur_bilder(b)) { aus.push(json!({ "t": "BlockQuote", "c": innen })) } else { aus.extend(innen) }
                }
                "Header" if leer(liste(&c[2])) => {}
                "RawBlock" | "Null" => {}
                _ => aus.push(b.clone()),
            }
        }
        self.paaren(aus)
    }

    /// Verbindet Bilder und Tabellen mit der Beschriftung davor oder danach.
    fn paaren(&self, v: Vec<Value>) -> Vec<Value> {
        // Mit der Formatvorlage „Beschriftung“ oder von Hand getippt: „Abb. 2: Skizze“.
        let unterschrift = |b: Option<&Value>, gesucht: Art| -> Option<Vec<Value>> {
            let b = b?;
            let i = liste(&b["c"]);
            let klar = klartext(i);
            let p = vorsatz(&klar);
            let passt = match art(b) {
                "Unterschrift" => p.is_none_or(|p| p.art == gesucht),
                "Para" => klar.chars().count() < 400 && p.is_some_and(|p| p.art == gesucht && p.deutlich),
                _ => false,
            };
            passt.then(|| i.to_vec())
        };
        let offene_tabelle = |b: Option<&Value>| b.is_some_and(|b| art(b) == "Tabelle" && liste(&b["c"][1]).is_empty());
        let mut aus = Vec::new();
        let mut i = 0;
        while i < v.len() {
            let (b, n) = (&v[i], v.get(i + 1));
            i += 1;
            if nur_bilder(b) {
                let u = unterschrift(n, Art::Bild);
                i += usize::from(u.is_some());
                aus.push(json!({ "t": "Abbildung", "c": [b["c"], u] }));
            } else if offene_tabelle(Some(b)) && let Some(u) = unterschrift(n, Art::Tabelle).filter(|_| !offene_tabelle(v.get(i + 1))) {
                i += 1;
                aus.push(json!({ "t": "Tabelle", "c": [b["c"][0], u] }));
            } else if offene_tabelle(n) && let Some(u) = unterschrift(Some(b), Art::Tabelle) {
                i += 1;
                aus.push(json!({ "t": "Tabelle", "c": [v[i - 1]["c"][0], u] }));
            } else if n.is_some_and(nur_bilder) && let Some(u) = unterschrift(Some(b), Art::Bild).filter(|_| unterschrift(v.get(i + 1), Art::Bild).is_none()) {
                i += 1;
                aus.push(json!({ "t": "Abbildung", "c": [v[i - 1]["c"], u] }));
            } else {
                aus.push(b.clone());
            }
        }
        aus
    }

    fn bloecke(&mut self, v: &[Value]) -> Vec<String> {
        let v = self.glaetten(v, "");
        self.geglaettet(&v)
    }

    fn geglaettet(&mut self, v: &[Value]) -> Vec<String> {
        let mut aus: Vec<String> = Vec::new();
        for (i, b) in v.iter().enumerate() {
            let text = self.block(b);
            match aus.last_mut() {
                _ if text.trim().is_empty() => {}
                Some(davor) if gehoert_dazu(v, i) => *davor += &format!("\n{text}"),
                _ => aus.push(text),
            }
        }
        aus
    }

    fn block(&mut self, b: &Value) -> String {
        let c = &b["c"];
        self.davor = None;
        match art(b) {
            "Para" | "Plain" => self.absatz(liste(c)),
            "Unterschrift" => format!("\\begin{{center}}\n  {}\n\\end{{center}}", self.absatz(liste(c))),
            "Abbildung" => self.abbildung(liste(&c[0]), c[1].as_array().map(Vec::as_slice)),
            "Tabelle" => self.tabelle(&c[0], liste(&c[1])),
            "Formel" => self.formelblock(c),
            "Verzeichnis" => match c.as_str() { Some("toc") => "\\tableofcontents", Some("lot") => "\\listoftables", _ => "\\listoffigures" }.into(),
            "Header" => self.ueberschrift(c),
            "CodeBlock" => {
                let text = self.schrift.quelltext(c[1].as_str().unwrap_or(""));
                let zeilen: Vec<String> = text.lines().map(|z| format!("{FEST}{z}")).collect();
                format!("\\begin{{verbatim}}\n{}\n{FEST}\\end{{verbatim}}", zeilen.join("\n"))
            }
            "BlockQuote" => format!("\\begin{{quote}}\n{}\n\\end{{quote}}", einruecken(&self.bloecke(liste(c)).join("\n\n"))),
            "BulletList" => self.aufzaehlung("itemize", "", liste(c)),
            "OrderedList" => {
                let (ab, zahl, ende) = (c[0][0].as_u64().unwrap_or(1), art(&c[0][1]), art(&c[0][2]));
                let z = match zahl { "LowerAlpha" => "\\alph*", "UpperAlpha" => "\\Alph*", "LowerRoman" => "\\roman*", "UpperRoman" => "\\Roman*", _ => "\\arabic*" };
                let zeichen = match ende { "OneParen" => format!("{z})"), "TwoParens" => format!("({z})"), _ => format!("{z}.") };
                let mut optionen = Vec::new();
                if zeichen != "\\arabic*." || self.listen > 0 {
                    optionen.push(format!("label={zeichen}"));
                }
                if ab != 1 {
                    optionen.push(format!("start={ab}"));
                }
                if !optionen.is_empty() {
                    self.pakete.insert("enumitem");
                }
                let optionen = if optionen.is_empty() { String::new() } else { format!("[{}]", optionen.join(", ")) };
                self.aufzaehlung("enumerate", &optionen, liste(&c[1]))
            }
            "DefinitionList" => {
                let punkte: Vec<String> = liste(c).iter().map(|p| {
                    let wort = self.inline(liste(&p[0]));
                    let text: Vec<String> = liste(&p[1]).iter().flat_map(|d| self.bloecke(liste(d))).collect();
                    format!("\\item[{{{}}}] {}", wort.trim(), einruecken(&text.join("\n\n")).trim_start())
                }).collect();
                format!("\\begin{{description}}\n{}\n\\end{{description}}", einruecken(&punkte.join("\n")))
            }
            "LineBlock" => {
                let zeilen: Vec<String> = liste(c).iter().map(|z| self.inline(liste(z))).collect();
                zeilen.join("\\\\\n")
            }
            "HorizontalRule" => "\\par\\noindent\\hrulefill\\par".into(),
            _ => String::new(),
        }
    }

    fn absatz(&mut self, v: &[Value]) -> String {
        let t = self.inline(v);
        // Umbrüche am Rand bewirken in LaTeX nur eine Warnung, zwei hintereinander meinen einen neuen Absatz.
        let mut t = t.replace("\\\\\n\\\\\n", "\n\n").trim().to_string();
        for umbruch in ["\\\\", "\\newline"] {
            while let Some(kurz) = t.strip_suffix(umbruch) {
                t = kurz.trim_end().into();
            }
            while let Some(kurz) = t.strip_prefix(umbruch) {
                t = kurz.trim_start().into();
            }
        }
        // Vor und nach einer abgesetzten Formel bleibt keine Leerstelle am Zeilenrand.
        let fertig: Vec<&str> = t.split('\n').map(str::trim_end).collect();
        fertig.join("\n").replace("\\]\n ", "\\]\n").replace("\n\n\n", "\n\n").replace("\\\\\n\n", "\n\n")
    }

    fn formelblock(&mut self, c: &Value) -> String {
        let tex = self.schrift.formel(c[0].as_str().unwrap_or("")).trim().to_string();
        if tex.is_empty() {
            return String::new();
        }
        let ids: Vec<String> = liste(&c[2]).iter().filter_map(|i| i.as_str().map(String::from)).collect();
        let Some(nr) = c[1].as_str() else { return format!("\\[\n{}\n\\]", einruecken(&tex)) };
        let (label, _) = self.merken(&ids, Art::Gleichung, "", true);
        self.neue_nummern.entry((Art::Gleichung, nr.into())).and_modify(|n| *n = None).or_insert(Some(label.clone()));
        format!("\\begin{{equation}}\n{}\n\\end{{equation}}", einruecken(&format!("{tex}\n\\label{{{label}}}")))
    }

    fn ueberschrift(&mut self, c: &Value) -> String {
        let klar = klartext(liste(&c[2]));
        let getippt = if self.getippt { nummer_vorn(&klar) } else { 0 };
        let ebene = c[0].as_u64().unwrap_or(1).saturating_sub(self.ebene_ab) as usize + usize::from(!self.kapitel);
        let mut ids = Vec::new();
        ids.extend(c[1][0].as_str().filter(|s| !s.is_empty()).map(String::from));
        anker(liste(&c[2]), &mut ids);
        let inhalt = streichen(liste(&c[2]), &mut { getippt });
        self.abschnitt = kurzname(&klartext(&inhalt));
        let ohne = self.nummeriert && (liste(&c[1][1]).iter().any(|k| k == "unnumbered") || (self.getippt && getippt == 0));
        if self.zelle > 0 {
            return format!("\\textbf{{{}}}", self.inline(&inhalt).trim());
        }
        self.schrift.kopf = true;
        let kurz = self.inline(&inhalt).trim().to_string();
        self.schrift.kopf = false;
        let noten: String = inhalt.iter().filter(|i| art_note(i)).map(|n| self.fussnote(liste(&n["c"]))).collect();
        const NAMEN: [&str; 6] = ["chapter", "section", "subsection", "subsubsection", "paragraph", "subparagraph"];
        let name = NAMEN[ebene.min(5)];
        let befehl = match name { "chapter" if ohne => "addchap".into(), "section" if ohne => "addsec".into(), _ if ohne => format!("{name}*"), _ => name.to_string() };
        let name = self.abschnitt.clone();
        let (label, genannt) = self.merken(&ids, Art::Abschnitt, &name, self.nummeriert && !ohne);
        let vorn = if noten.is_empty() || befehl.ends_with('*') { String::new() } else { format!("[{{{kurz}}}]") };
        format!("\\{befehl}{vorn}{{{kurz}{noten}}}{}", if genannt { format!("\n\\label{{{label}}}") } else { String::new() })
    }

    fn aufzaehlung(&mut self, umgebung: &str, optionen: &str, punkte: &[Value]) -> String {
        self.listen += 1;
        let punkte: Vec<Vec<String>> = punkte.iter().map(|p| self.bloecke(liste(p))).collect();
        self.listen -= 1;
        // Mehr als vier Ebenen erlaubt LaTeX nicht.
        if self.listen >= 4 {
            return punkte.concat().join("\n\n");
        }
        let punkte: Vec<String> = punkte
            .into_iter()
            .map(|p| {
                // Unterlisten hängen direkt am Text, nur Absätze brauchen eine Leerzeile.
                let mut text = String::new();
                for t in p {
                    if !text.is_empty() {
                        text.push_str(if t.starts_with("\\begin{itemize}") || t.starts_with("\\begin{enumerate}") { "\n" } else { "\n\n" });
                    }
                    text.push_str(&t);
                }
                format!("\\item {}", schuetzen(einruecken(&text).trim_start().into()))
            })
            .collect();
        format!("\\begin{{{umgebung}}}{optionen}\n{}\n\\end{{{umgebung}}}", einruecken(&punkte.join("\n")))
    }

    fn zellentext(&mut self, c: &Value) -> (String, bool) {
        self.zelle += 1;
        let teile = self.bloecke(liste(&c[4]));
        self.zelle -= 1;
        let mehr = teile.len() > 1 || teile.iter().any(|t| ["\\newline", "\\begin{", "\\includegraphics"].iter().any(|m| t.contains(m)));
        let mut text = String::new();
        for t in teile {
            if !text.is_empty() {
                text.push_str(if text.ends_with('}') && text.contains("\\end{") || t.starts_with("\\begin{") { "\n" } else { "\\newline " });
            }
            text.push_str(&t);
        }
        (schuetzen(text), mehr)
    }

    fn tabelle(&mut self, t: &Value, beschriftung: &[Value]) -> String {
        struct Feld {
            text: String,
            zeichen: usize,
            mehr: bool,
            aus: char,
            hoch: usize,
            breit: usize,
        }
        let innen = self.zelle > 0;
        let c = &t["c"];
        let n = liste(&c[2]).len();
        let kopfzeilen = liste(&c[3][1]).len();
        let (reihen, noten) = self.mit_noten(|s| {
            zellen(t)
                .iter()
                .map(|z| {
                    z.iter()
                        .map(|f| {
                            let (text, mehr) = s.zellentext(f);
                            let zeichen = klartext(&zeilen(liste(&f[4]))).trim().chars().count();
                            let aus = match art(&f[1]) { "AlignRight" => 'r', "AlignCenter" => 'c', "AlignLeft" => 'l', _ => ' ' };
                            Feld { text, zeichen, mehr, aus, hoch: f[2].as_u64().unwrap_or(1).max(1) as usize, breit: f[3].as_u64().unwrap_or(1).max(1) as usize }
                        })
                        .collect::<Vec<_>>()
                })
                .collect::<Vec<_>>()
        });
        if n == 0 || reihen.is_empty() {
            return String::new();
        }

        // Jede Zelle an ihren Platz. Darüberliegende hohe Zellen belegen Felder der nächsten Zeilen.
        let mut belegt = vec![0usize; n];
        let mut raster: Vec<Vec<(usize, Option<&Feld>)>> = Vec::new();
        for z in &reihen {
            let (mut spalte, mut zeile, mut naechste) = (0, Vec::new(), z.iter());
            while spalte < n {
                if belegt[spalte] > 0 {
                    belegt[spalte] -= 1;
                    zeile.push((spalte, None));
                    spalte += 1;
                    continue;
                }
                let Some(f) = naechste.next() else {
                    zeile.push((spalte, None));
                    spalte += 1;
                    continue;
                };
                let breit = f.breit.min(n - spalte);
                belegt[spalte..spalte + breit].fill(f.hoch - 1);
                zeile.push((spalte, Some(f)));
                spalte += breit;
            }
            raster.push(zeile);
        }

        let (mut laenge, mut mehr) = (vec![0usize; n], vec![false; n]);
        let mut richtung = vec![' '; n];
        for (s, r) in richtung.iter_mut().enumerate() {
            *r = match art(&liste(&c[2])[s][0]) { "AlignRight" => 'r', "AlignCenter" => 'c', "AlignLeft" => 'l', _ => ' ' };
            let mut hier = raster.iter().skip(kopfzeilen).flatten().filter(|(p, f)| *p == s && f.is_some_and(|f| f.breit == 1 && !f.text.is_empty())).filter_map(|(_, f)| f.map(|f| f.aus));
            if let Some(a) = hier.next() && a != ' ' && hier.all(|b| b == a) {
                *r = a;
            }
            if *r == ' ' {
                *r = 'l';
            }
        }
        for (s, f) in raster.iter().flatten().filter_map(|(s, f)| f.map(|f| (*s, f))).filter(|(_, f)| f.breit == 1) {
            laenge[s] = laenge[s].max(f.zeichen);
            mehr[s] |= f.mehr;
        }
        let lang = !innen && reihen.len() > LANGE_TABELLE;
        let breit = !innen && (mehr.contains(&true) || laenge.iter().sum::<usize>() + 3 * n > 80);
        if breit || lang {
            let grenze = if laenge.iter().any(|l| *l > 25) { 25 } else { laenge.iter().sum::<usize>() / n };
            for s in 0..n {
                mehr[s] |= breit && laenge[s] > grenze;
            }
            if breit && !mehr.contains(&true) {
                mehr.fill(true);
            }
        }
        let anteile: Vec<f64> = laenge.iter().map(|l| (*l).clamp(5, 60) as f64).collect();
        let summe: f64 = anteile.iter().sum();
        let spalten: String = (0..n)
            .map(|s| match (mehr[s] && !innen, lang) {
                (true, false) => { self.pakete.insert("tabularx"); if richtung[s] == 'r' { "R".into() } else if richtung[s] == 'c' { "C".into() } else { "L".to_string() } }
                (true, true) => format!("P{{{:.2}\\linewidth}}", anteile[s] / summe * 0.9),
                _ => richtung[s].to_string(),
            })
            .collect();
        if lang {
            self.pakete.insert("longtable");
        }

        let zeile = |(nr, z): (usize, &Vec<(usize, Option<&Feld>)>)| {
            let felder: Vec<String> = z
                .iter()
                .map(|(s, f)| {
                    let Some(f) = f else { return String::new() };
                    let breit = f.breit.min(n - s);
                    let mut t = f.text.clone();
                    let hoch = f.hoch.min(raster.len() - nr);
                    if hoch > 1 && !t.is_empty() {
                        t = format!("\\multirow{{{hoch}}}{{{}}}{{{t}}}", if mehr[*s] && !innen { "=" } else { "*" });
                    }
                    if breit > 1 {
                        let art = if f.zeichen > 40 || f.mehr { format!("p{{{:.2}\\linewidth}}", breit as f64 / n as f64 * 0.9) } else if f.aus == ' ' { "l".into() } else { f.aus.to_string() };
                        t = format!("\\multicolumn{{{breit}}}{{{art}}}{{{t}}}");
                    }
                    t
                })
                .collect();
            format!("{} \\\\", felder.join(" & ").trim_end())
        };
        if reihen.iter().flatten().any(|f| f.hoch > 1) {
            self.pakete.insert("multirow");
        }
        let alle: Vec<String> = raster.iter().enumerate().map(zeile).collect();
        let hat_kopf = kopfzeilen > 0 && kopfzeilen < alle.len() && raster[..kopfzeilen].iter().flatten().any(|(_, f)| f.is_some_and(|f| !f.text.is_empty()));
        let ab = if hat_kopf || kopfzeilen >= alle.len() { 0 } else { kopfzeilen };
        let kopf = if hat_kopf { format!("{}\n\\midrule\n", alle[..kopfzeilen].join("\n")) } else { String::new() };
        let rumpf = alle[if hat_kopf { kopfzeilen } else { ab }..].join("\n");
        self.pakete.insert("booktabs");

        let ((text, label), mehr_noten) = if innen || leer(beschriftung) { Default::default() } else { self.mit_noten(|s| s.beschriftung(beschriftung, Art::Tabelle)) };
        if lang {
            let oben = if text.is_empty() { String::new() } else { format!("{text}{} \\\\\n", label.replace('\n', "")) };
            let rest = einruecken(&format!("{oben}\\toprule\n{kopf}{}{rumpf}\n\\bottomrule", if hat_kopf { "\\endfirsthead\n\\toprule\n".to_string() + &kopf + "\\endhead\n" } else { String::new() }));
            return format!("\\begin{{longtable}}{{{spalten}}}\n{rest}\n\\end{{longtable}}{noten}{mehr_noten}");
        }
        let x = !innen && mehr.contains(&true);
        let (auf, zu) = if x { ("tabularx}{\\linewidth", "tabularx") } else { ("tabular", "tabular") };
        let inhalt = if innen { format!("{}\n", alle.join("\n")) } else { format!("\\toprule\n{kopf}{rumpf}\n\\bottomrule\n") };
        let gitter = format!("\\begin{{{auf}}}{{{spalten}}}\n{}\n\\end{{{zu}}}", einruecken(inhalt.trim_end()));
        if innen {
            return gitter;
        }
        let klein = if n > 7 { "\\footnotesize\n" } else { "" };
        if text.is_empty() {
            return format!("\\begin{{center}}\n{}\n\\end{{center}}{noten}", einruecken(&format!("{klein}{gitter}")));
        }
        format!("\\begin{{table}}[htbp]\n{}\n\\end{{table}}{mehr_noten}{noten}", einruecken(&format!("\\centering\n{text}{label}\n{klein}{gitter}")))
    }
}

/// Eine abgesetzte Formel gehört zum Absatz davor. Mit einer Leerzeile dazwischen würde der Abstand zu groß.
fn gehoert_dazu(v: &[Value], i: usize) -> bool {
    i > 0 && art(&v[i]) == "Formel" && art(&v[i - 1]) == "Para"
}

fn art_note(i: &Value) -> bool {
    art(i) == "Note"
}

/// Länge einer getippten Nummer vor einer Überschrift, samt Leerzeichen: `2.1 Aufbau`.
fn nummer_vorn(text: &str) -> usize {
    let ohne = text.trim_start();
    let nr = if ohne.starts_with(|c: char| c.is_ascii_digit()) { nummer(ohne) } else { "" };
    let rest = ohne[nr.len()..].trim_start_matches(['.', ')']);
    let weiter = rest.trim_start();
    // Jahreszahlen wie „2026 im Rückblick“ sind keine Nummer.
    if nr.is_empty() || nr.split('.').any(|t| t.len() > 2) || rest.len() == weiter.len() || weiter.is_empty() { 0 } else { text[..text.len() - weiter.len()].chars().count() }
}

fn vorspann(s: &Schreiber, titel: &[String]) -> String {
    let hat = |p| s.pakete.contains(p);
    let mut z = vec![
        format!("\\documentclass[a4paper, 11pt, parskip=half]{{{}}}", if s.kapitel { "scrreprt" } else { "scrartcl" }),
        "\\usepackage[T1]{fontenc}".into(),
        // Deutsch und Englisch bringt jedes TeX Live mit, für andere Sprachen genügen die Angaben in babel selbst.
        format!("\\usepackage[{}{}]{{babel}}", s.v.sprache, if ["ngerman", "english", "british"].contains(&s.v.sprache.as_str()) { "" } else { ", provide=*" }),
        "\\usepackage{lmodern}".into(),
        "\\usepackage{microtype}".into(),
        "\\usepackage{amsmath, amssymb}".into(),
        "\\usepackage{graphicx}".into(),
    ];
    if hat("booktabs") {
        let mut tabellen = vec!["booktabs"];
        tabellen.extend(["tabularx", "longtable", "multirow"].into_iter().filter(|p| hat(p)));
        if hat("longtable") && !hat("tabularx") {
            tabellen.push("array");
        }
        z.push(format!("\\usepackage{{{}}}", tabellen.join(", ")));
    }
    if hat("tabularx") {
        z.push("% Spalten, die umbrechen: links, mittig, rechts".into());
        for (name, wie) in [("L", "raggedright"), ("C", "centering"), ("R", "raggedleft")] {
            z.push(format!("\\newcolumntype{{{name}}}{{>{{\\{wie}\\arraybackslash}}X}}"));
        }
    }
    if hat("longtable") {
        z.push("\\newcolumntype{P}[1]{>{\\raggedright\\arraybackslash}p{#1}}".into());
    }
    if hat("enumitem") {
        z.push("\\usepackage{enumitem}".into());
    }
    if hat("ulem") {
        z.push("\\usepackage[normalem]{ulem}".into());
    }
    z.push("\\usepackage[hidelinks]{hyperref}".into());
    if !s.nummeriert {
        z.push(format!("\n% Überschriften ohne Nummern, wie in der Word-Datei\n\\setcounter{{secnumdepth}}{{{}}}", if s.kapitel { -1 } else { 0 }));
    }
    if !titel.is_empty() {
        z.push(format!("\n{}", titel.join("\n")));
    }
    z.join("\n") + "\n"
}

/// Schreibt das ganze Projekt. `daten` ist die Ausgabe von `pandoc -t json`.
pub fn schreiben(daten: &Value, v: &Vorgaben, bild: &mut Bildholer) -> Fertig {
    let meta = &daten["meta"];
    let mut bloecke = liste(&daten["blocks"]).to_vec();
    // Steht der Titel nur in den Eigenschaften der Datei, gibt es ihn im Text oft noch einmal.
    if let (Some(t), true) = (&v.titel, meta["title"].is_null()) {
        let gleich = |b: &Value| matches!(art(b), "Para" | "Div") && klartext(&zeilen(std::slice::from_ref(b))).trim().to_lowercase() == t.trim().to_lowercase();
        let kopf = bloecke.iter().position(|b| art(b) == "Header").unwrap_or(bloecke.len());
        if let Some(i) = bloecke[..kopf].iter().position(gleich) {
            bloecke.remove(i);
        }
    }
    let mut koepfe = Vec::new();
    fn sammeln<'v>(v: &'v [Value], aus: &mut Vec<&'v Value>) {
        for b in v {
            match art(b) {
                "Header" if !leer(liste(&b["c"][2])) => aus.push(&b["c"]),
                "Div" => sammeln(liste(&b["c"][1]), aus),
                _ => {}
            }
        }
    }
    sammeln(&bloecke, &mut koepfe);
    let ebene_ab = koepfe.iter().filter_map(|k| k[0].as_u64()).min().unwrap_or(1);
    let oberste = koepfe.iter().filter(|k| k[0] == ebene_ab).count();
    let getippt = koepfe.iter().filter(|k| nummer_vorn(&klartext(liste(&k[2]))) > 0).count() * 2 > koepfe.len();
    let kapitel = oberste >= KAPITEL_AB && woerter(&Value::from(bloecke.clone())) >= KAPITEL_AB_WOERTERN;

    // Erster Durchgang: Welche Ziele gibt es, und worauf wird verwiesen? Erst der zweite holt die Bilder.
    let (mut marken, mut nummern, mut gebraucht) = (HashMap::new(), HashMap::new(), HashSet::new());
    let mut ohne_bild = |_: &Bildwunsch| Some(String::new());
    let mut runde = |bild: &mut Bildholer| {
        let mut s = Schreiber {
            v, bild,
            schrift: Schrift { deutsch: v.sprache.contains("german"), kopf: false, fremd: BTreeSet::new() },
            marken: std::mem::take(&mut marken),
            nummern: std::mem::take(&mut nummern),
            gebraucht: std::mem::take(&mut gebraucht),
            neue_marken: HashMap::new(), neue_nummern: HashMap::new(), labels: HashSet::new(), pakete: BTreeSet::new(),
            kapitel, nummeriert: v.nummern || getippt, getippt, ebene_ab,
            abschnitt: String::new(), davor: None, zelle: 0, listen: 0, noten: None,
        };
        let fertig = dokument(&mut s, meta, &bloecke);
        (marken, nummern, gebraucht) = (std::mem::take(&mut s.neue_marken), std::mem::take(&mut s.neue_nummern), std::mem::take(&mut s.gebraucht));
        fertig
    };
    runde(&mut ohne_bild);
    runde(bild)
}

fn dokument(s: &mut Schreiber, meta: &Value, bloecke: &[Value]) -> Fertig {
    let angabe = |s: &mut Schreiber, name: &str| -> Option<String> {
        let m = &meta[name];
        s.davor = None;
        let teile: Vec<String> = match art(m) {
            "MetaList" => liste(&m["c"]).iter().map(|e| s.inline(liste(&e["c"]))).collect(),
            "MetaBlocks" => vec![s.bloecke(liste(&m["c"])).join("\n\n")],
            "MetaInlines" => vec![s.inline(liste(&m["c"]))],
            "MetaString" => vec![s.text(m["c"].as_str().unwrap_or(""))],
            _ => vec![],
        };
        Some(teile.iter().map(|t| t.trim()).filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" \\and ")).filter(|t| !t.is_empty())
    };
    let v = s.v;
    let titel = angabe(s, "title").or_else(|| { s.davor = None; v.titel.as_ref().map(|t| s.text(t)) });
    let mut kopf = Vec::new();
    if let Some(t) = &titel {
        kopf.push(format!("\\title{{{t}}}"));
        kopf.extend(angabe(s, "subtitle").map(|t| format!("\\subtitle{{{t}}}")));
        s.davor = None;
        kopf.extend(angabe(s, "author").or_else(|| v.autor.as_ref().map(|t| s.text(t))).map(|t| format!("\\author{{{t}}}")));
        kopf.push(format!("\\date{{{}}}", angabe(s, "date").unwrap_or_default()));
    }
    let mut haupt: Vec<String> = Vec::new();
    if titel.is_some() {
        haupt.push("\\maketitle".into());
    }
    if let Some(a) = angabe(s, "abstract") {
        haupt.push(format!("\\begin{{abstract}}\n{}\n\\end{{abstract}}", einruecken(&a)));
    }

    let glatt = s.glaetten(bloecke, "");
    let mut dateien: Vec<(String, String)> = Vec::new();
    let mut offen = false;
    for (i, b) in glatt.iter().enumerate() {
        let beginnt = art(b) == "Header" && b["c"][0] == s.ebene_ab;
        let text = s.block(b);
        if text.trim().is_empty() {
            continue;
        }
        if s.kapitel && beginnt {
            let name = if s.abschnitt.is_empty() { "kapitel".to_string() } else { s.abschnitt.replace('-', "_") };
            let pfad = format!("kapitel/{:02}_{name}", dateien.len() + 1);
            haupt.push(format!("\\input{{{pfad}}}"));
            dateien.push((format!("{pfad}.tex"), text));
            offen = true;
        } else if offen && art(b) != "Verzeichnis" && let Some((_, t)) = dateien.last_mut() {
            t.push_str(if gehoert_dazu(&glatt, i) { "\n" } else { "\n\n" });
            t.push_str(&text);
        } else {
            offen = false;
            match haupt.last_mut() {
                Some(davor) if gehoert_dazu(&glatt, i) => *davor += &format!("\n{text}"),
                _ => haupt.push(text),
            }
        }
    }
    if haupt.is_empty() {
        haupt.push("% In der Word-Datei steht kein Text.\n\\mbox{}".into());
    }
    for (_, t) in &mut dateien {
        *t = t.replace(FEST, "") + "\n";
    }
    let mut rumpf = String::new();
    for (i, t) in haupt.iter().enumerate() {
        // Kapitel stehen direkt untereinander.
        let dicht = i > 0 && t.starts_with("\\input{") && haupt[i - 1].starts_with("\\input{");
        rumpf.push_str(if dicht { "\n" } else { "\n\n" });
        rumpf.push_str(t);
    }
    let main = format!("{}\n\\begin{{document}}{rumpf}\n\n\\end{{document}}\n", vorspann(s, &kopf)).replace(FEST, "");
    dateien.insert(0, ("main.tex".into(), main));
    Fertig { dateien, fremd: std::mem::take(&mut s.schrift.fremd) }
}
