//! Merkt sich fertig gezeichnete Diagramme (`tikzpicture`). In Arbeiten mit vielen Plots kosten
//! sie fast die ganze Zeit, obwohl sich selten eines ändert.
//!
//! Ein eigener Lauf hängt jedes neue Diagramm als Seite an ein Wegwerf-PDF. Die Seiten landen in
//! `.texwell/gemerkt`, und die nächsten Läufe setzen sie ein, statt neu zu zeichnen. Erkannt wird
//! ein Diagramm an seinem Text und an allem, was es sonst beeinflussen kann: Vorspann, Definitionen
//! und Daten. Was sich nicht sicher beurteilen lässt, wird jedes Mal gezeichnet.

use super::{
    Orte,
    fortschritt::Balken,
    prozess::{Abbruch, Ende, ausfuehren, ausfuehren_mit},
    texlive::Tex,
};
use crate::dateien::{Ergebnis, atomar, fehler, lesen};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

const LAYER: &str = include_str!("diagramme.tex");
/// Ein Lauf und das Aufnehmen nebenher schreiben dasselbe Verzeichnis.
static VERZEICHNIS: Mutex<()> = Mutex::new(());
fn sperren() -> MutexGuard<'static, ()> {
    VERZEICHNIS.lock().unwrap_or_else(PoisonError::into_inner)
}
/// Ab so vielen neuen Diagrammen lohnt der eigene Lauf sofort. Weniger nimmt Texwell nebenher auf.
const VIELE: usize = 4;
/// Ordner für das Aufnehmen nebenher.
const BAU: &str = "bau";
/// Auch alte Fassungen bleiben eine Weile, damit Rückgängigmachen schnell ist.
const AUFHEBEN: usize = 400;

#[derive(Debug, PartialEq, Clone)]
pub struct Diagramm {
    pub datei: String,
    pub von: usize,
    pub bis: usize,
    pub schluessel: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct Gemerkt {
    archiv: String,
    seite: u32,
    breite: String,
    hoehe: String,
    tiefe: String,
    umstand: String,
    zuletzt: u64,
}

#[derive(Serialize, Deserialize, Default, Debug)]
#[serde(default)]
struct Verzeichnis {
    lauf: u64,
    fertig: BTreeMap<String, Gemerkt>,
    /// Lassen sich nicht merken, etwa weil sie Fehler enthalten.
    nie: HashMap<String, u64>,
    /// Wie oft ein Diagramm nicht mehr zu seiner Umgebung passte.
    unpassend: HashMap<String, u32>,
}

fn hash(tun: impl FnOnce(&mut DefaultHasher)) -> String {
    let mut h = DefaultHasher::new();
    tun(&mut h);
    format!("{:016x}", h.finish())
}

fn ist_buchstabe(b: u8) -> bool {
    b.is_ascii_alphabetic() || b == b'@'
}

/// Befehle in einem Text, ohne Backslash.
fn befehle(text: &str) -> impl Iterator<Item = &str> {
    text.match_indices('\\').map(|(i, _)| {
        let rest = &text[i + 1..];
        &rest[..rest.bytes().position(|b| !ist_buchstabe(b)).unwrap_or(rest.len())]
    })
}

/// Hängt das Diagramm von Nummern, Verweisen oder anderen Dateien ab?
fn unsicher(text: &str) -> bool {
    const TEILE: [&str; 5] = ["remember picture", "overlay", "legend to name", "\\begin{tikzpicture}", "name prefix"];
    const NAMEN: [&str; 38] = [
        "label", "value", "arabic", "roman", "Roman", "alph", "Alph", "footnote", "footnotemark", "index", "href", "url", "input", "include", "import",
        "write", "global", "gdef", "xdef", "stepcounter", "setcounter", "addtocounter", "refstepcounter", "today", "jobname", "csname", "verb", "lstinline",
        "caption", "inputlineno", "directlua", "includestandalone", "message", "typeout", "openout", "immediate", "thepage", "aftergroup",
    ];
    TEILE.iter().any(|t| text.contains(t))
        || befehle(text).any(|b| {
            b.contains('@') || NAMEN.contains(&b) || b.ends_with("ref") || b.contains("cite") || b.to_lowercase().starts_with("gls") || (b.starts_with("the") && b != "theta")
        })
}

/// Legt dieser Befehl etwas fest, das spätere Diagramme verändern kann?
fn legt_fest(b: &str) -> bool {
    const ANFANG: [&str; 15] = ["new", "renew", "provide", "Declare", "New", "Renew", "Provide", "set", "define", "pgf", "usetikz", "usepgf", "tikz", "colorlet", "addto"];
    const NAMEN: [&str; 13] = ["def", "gdef", "edef", "xdef", "let", "color", "sisetup", "pagecolor", "selectcolormodel", "input", "makeatletter", "fontsize", "selectfont"];
    NAMEN.contains(&b) || (ANFANG.iter().any(|a| b.starts_with(a)) && !matches!(b, "newpage" | "newline" | "setcounter"))
}

/// Kann ein Diagramm, das jedes Mal gezeichnet wird, spätere verändern? Sonst endet alles mit ihm.
fn wirkt_weiter(text: &str) -> bool {
    ["global", "gdef", "xdef", "aftergroup", "directlua", "csname", "counter"].iter().any(|t| text.contains(t))
        || befehle(text).any(|b| b.contains('@') || ["input", "include", "import"].contains(&b) || ["new", "Declare", "New", "Provide"].iter().any(|a| b.starts_with(a)))
}

/// Der Text so, wie TeX ihn liest: ohne Einzüge und Kommentare, Umbrüche als Leerzeichen. Wer nur
/// einrückt, zeichnet damit nichts neu. Können Leerzeichen zählen, bleibt alles, wie es ist.
fn schlicht(text: &str) -> String {
    if ["catcode", "obey", "listing", "lstset", "minted", "erbatim", "{comment}", "scantokens", "linechar", "filecontents"].iter().any(|t| text.contains(t)) {
        return text.to_owned();
    }
    let mut aus = String::with_capacity(text.len());
    let mut luecke = false;
    for zeile in text.split('\n') {
        let z = zeile.trim_matches([' ', '\t', '\r']);
        if z.is_empty() {
            aus.push('\n'); // Leerzeile, für TeX ein Absatz
            luecke = false;
            continue;
        }
        let (mut befehl, mut kommentar) = (false, false);
        for c in z.chars() {
            if !befehl && matches!(c, ' ' | '\t') {
                luecke = true;
                continue;
            }
            if std::mem::take(&mut luecke) {
                aus.push(' ');
            }
            if !befehl && c == '%' {
                aus.push('\u{1}'); // verbindet mit der nächsten Zeile, trennt aber Befehle
                kommentar = true;
                break;
            }
            aus.push(c);
            befehl = c == '\\' && !befehl;
        }
        if befehl {
            aus.push('\u{2}');
        }
        luecke = !kommentar && !befehl;
    }
    aus
}

const BILDER: [&str; 5] = ["png", "jpg", "jpeg", "pdf", "eps"];

/// Das Argument nach `\includegraphics` und Ähnlichem, hinter Stern und Optionen.
fn dateiargument(rest: &str) -> Option<&str> {
    let mut r = rest.trim_start_matches('*').trim_start();
    if r.starts_with('[') {
        let mut tiefe = 0;
        let ende = r.char_indices().find(|(_, c)| {
            tiefe += match c {
                '{' => 1,
                '}' => -1,
                _ => 0,
            };
            tiefe == 0 && *c == ']'
        })?;
        r = r[ende.0 + 1..].trim_start();
    }
    let r = r.strip_prefix('{')?;
    Some(&r[..r.find('}')?])
}

/// Welche Bilder und Daten des Projekts dieser Text benutzt. Steht ein Name nicht ausgeschrieben da
/// oder passt er zu keiner Datei, zählen alle dieser Art. `eigenes`: das PDF des Dokuments selbst.
fn gemeint<'a>(text: &str, alle: &'a [String], eigenes: &str) -> BTreeSet<&'a str> {
    let klein = text.to_ascii_lowercase();
    let mut gefunden = BTreeSet::new();
    let endung = |p: &str| p.rsplit('/').next().and_then(|n| n.rsplit_once('.')).map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    let suchen = |name: &str, da: &[&'a str]| -> Vec<&'a str> {
        let mut n = name.trim().trim_matches('"');
        while let Some(k) = n.strip_prefix("./").or_else(|| n.strip_prefix("../")) {
            n = k;
        }
        let passt = |p: &str| p == n || p.strip_suffix(n).is_some_and(|v| v.ends_with('/'));
        if n.is_empty() || n.contains(['\\', '#', '$', '{', '^', '%']) {
            return vec![];
        }
        da.iter().filter(|p| { let p = p.to_ascii_lowercase(); passt(&p) || p.rsplit_once('.').is_some_and(|(ohne, _)| passt(ohne)) }).copied().collect()
    };

    let bilder: Vec<&'a str> = alle.iter().map(String::as_str).filter(|p| BILDER.contains(&endung(p).as_str()) && *p != eigenes).collect();
    for wort in ["graphics", "pgfimage", "pgfdeclareimage"] {
        for (i, _) in klein.match_indices(wort) {
            let rest = &klein[i + wort.len()..];
            let paket = klein[..i].ends_with(['{', ',', ' ']) && rest.starts_with(['}', ',']);
            if rest.starts_with(|c: char| c.is_ascii_alphabetic()) || paket {
                continue;
            }
            let treffer = if wort == "pgfdeclareimage" { vec![] } else { dateiargument(rest).map(|a| suchen(a, &bilder)).unwrap_or_default() };
            gefunden.extend(if treffer.is_empty() { &bilder } else { &treffer });
        }
    }

    let arten: BTreeSet<String> = alle.iter().map(|p| endung(p)).filter(|e| !e.is_empty() && !BILDER.contains(&e.as_str()) && !["tex", "ltx", "bib"].contains(&e.as_str())).collect();
    for art in &arten {
        let punkt = format!(".{art}");
        let da: Vec<&'a str> = alle.iter().map(String::as_str).filter(|p| endung(p) == *art).collect();
        for (i, _) in klein.match_indices(&punkt) {
            let bis = i + punkt.len();
            if klein[bis..].starts_with(|c: char| c.is_ascii_alphanumeric()) {
                continue;
            }
            let trenner = klein[..i].rfind(['{', '}', '[', ']', '=', ',', '"', '\\', '#', '$', '\n']);
            let klar = trenner.is_none_or(|t| !matches!(klein.as_bytes()[t], b'}' | b'\\' | b'#' | b'$'));
            let name = klein[trenner.map_or(0, |t| t + 1)..bis].trim();
            let mut treffer = if klar { suchen(name, &da) } else { vec![] };
            if klar && treffer.is_empty() {
                treffer = suchen(name.rsplit(char::is_whitespace).next().unwrap_or(""), &da);
            }
            gefunden.extend(if treffer.is_empty() { &da } else { &treffer });
        }
    }
    gefunden
}

/// Woran sich zeigt, dass eine Datei anders ist. Neu geschrieben heißt noch nicht geändert.
fn abdruck(datei: &Path) -> String {
    let m = fs::metadata(datei).ok();
    let gross = m.as_ref().is_some_and(|m| m.len() > 8 * 1024 * 1024);
    hash(|h| if gross { m.map(|m| (m.len(), m.modified().ok())).hash(h) } else { fs::read(datei).ok().hash(h) })
}

/// Umgebungen, in denen TeX den Text direkt aus der Datei liest. In anderen könnte er schon
/// als Argument eingelesen sein, dann lässt sich nichts überspringen.
const UMGEBUNGEN: [&str; 22] = [
    "document", "figure", "figure*", "subfigure", "wrapfigure", "SCfigure", "sidewaysfigure", "center", "flushleft", "flushright", "minipage", "landscape", "quote", "quotation",
    "itemize", "enumerate", "description", "abstract", "appendix", "appendices", "table", "table*",
];
const WOERTLICH: [&str; 7] = ["verbatim", "verbatim*", "lstlisting", "minted", "comment", "Verbatim", "filecontents"];

struct Datei {
    /// (von, bis, Text)
    diagramme: Vec<(usize, usize, String)>,
    /// Definitionen außerhalb der Diagramme.
    festlegungen: String,
    /// Mit `\input` und Verwandten eingebundene Dateien.
    eingebunden: Vec<String>,
}

/// Geht den Text einmal durch. `haupt`: Diagramme zählen erst nach `\begin{document}`.
fn durchsehen(text: &str) -> Datei {
    let b = text.as_bytes();
    let mut d = Datei { diagramme: vec![], festlegungen: String::new(), eingebunden: vec![] };
    let (mut i, mut tiefe, mut stapel) = (0, 0i32, Vec::<String>::new());
    let argument = |ab: usize| -> Option<(&str, usize)> {
        let mut j = ab;
        while j < b.len() && (b[j] == b' ' || b[j] == b'*') {
            j += 1;
        }
        if b.get(j) != Some(&b'{') {
            return None;
        }
        let ende = j + text[j..].find('}')?;
        Some((text[j + 1..ende].trim(), ende + 1))
    };
    while i < b.len() {
        match b[i] {
            b'%' => i += text[i..].find('\n').unwrap_or(b.len() - i),
            b'{' => (tiefe, i) = (tiefe + 1, i + 1),
            b'}' => (tiefe, i) = (tiefe - 1, i + 1),
            b'\\' => {
                let laenge = b[i + 1..].iter().position(|c| !ist_buchstabe(*c)).unwrap_or(b.len() - i - 1);
                if laenge == 0 {
                    // \{ \% und Ähnliches. Das Zeichen kann mehrere Bytes haben.
                    i += 1 + text[i + 1..].chars().next().map_or(0, char::len_utf8);
                    continue;
                }
                let name = &text[i + 1..i + 1 + laenge];
                let nach = i + 1 + laenge;
                if (name == "verb" || name == "lstinline") && let Some(t) = text[nach..].trim_start_matches('*').chars().next() && t != '{' && t != '[' {
                    let ab = nach + text[nach..].find(t).unwrap_or(0) + t.len_utf8();
                    i = ab + text[ab..].find(t).map_or(0, |n| n + t.len_utf8());
                    continue;
                }
                if name == "begin" && let Some((umgebung, ende)) = argument(nach) {
                    if WOERTLICH.contains(&umgebung) {
                        let schluss = format!("\\end{{{umgebung}}}");
                        i = text[ende..].find(&schluss).map_or(b.len(), |n| ende + n + schluss.len());
                        continue;
                    }
                    if umgebung == "tikzpicture" {
                        const SCHLUSS: &str = "\\end{tikzpicture}";
                        let Some(n) = text[ende..].find(SCHLUSS) else { break };
                        let schluss = ende + n;
                        let koerper = &text[ende..schluss];
                        let zeilenanfang = text[..i].rfind('\n').map_or(0, |n| n + 1);
                        let letzte = koerper.rfind('\n').map_or(koerper, |n| &koerper[n..]);
                        let auskommentiert = letzte.replace("\\%", "").contains('%');
                        // Etwas anderes auf derselben Zeile könnte selbst ein tikzpicture sein.
                        let allein = text[zeilenanfang..i].trim().is_empty() && &text[i..ende] == "\\begin{tikzpicture}";
                        if allein && !auskommentiert && tiefe == 0 && stapel.iter().all(|u| UMGEBUNGEN.contains(&u.as_str())) && !unsicher(koerper) {
                            let zeile = |bis: usize| text[..bis].bytes().filter(|c| *c == b'\n').count() + 1;
                            d.diagramme.push((zeile(i), zeile(schluss), koerper.to_owned()));
                        } else if wirkt_weiter(koerper) {
                            d.festlegungen.push_str(koerper);
                        }
                        i = schluss + SCHLUSS.len();
                        continue;
                    }
                    stapel.push(umgebung.to_owned());
                    i = ende;
                    continue;
                }
                if name == "end" && let Some((umgebung, ende)) = argument(nach) {
                    if let Some(n) = stapel.iter().rposition(|u| u == umgebung) {
                        stapel.truncate(n);
                    }
                    i = ende;
                    continue;
                }
                if ["input", "include", "subfile"].contains(&name) && let Some((ziel, _)) = argument(nach) {
                    d.eingebunden.push(ziel.to_owned());
                }
                if legt_fest(name) {
                    // Bis zum Zeilenende, bei offenen Klammern weiter.
                    let (mut j, mut offen) = (nach, 0);
                    while j < b.len() && (b[j] != b'\n' || offen > 0) {
                        offen += match b[j] {
                            b'{' => 1,
                            b'}' => -1,
                            _ => 0,
                        };
                        j += 1;
                    }
                    d.festlegungen.push_str(&text[i..j]);
                    d.festlegungen.push('\n');
                }
                i = nach;
            }
            _ => i += 1,
        }
    }
    d
}

/// Findet alle Diagramme, die sich merken lassen, samt Schlüssel. Pfade so, wie TeX sie nennt.
pub fn finden(orte: &Orte, dazu: &str) -> Ergebnis<Vec<Diagramm>> {
    let haupt = orte.name.as_str();
    let mut wo = orte.auffindbar()?;
    // Bei einer Hauptdatei im Unterordner steht das PDF des Dokuments zweimal da.
    let eigenes = format!("{}.pdf", haupt.rsplit_once('.').map_or(haupt, |(s, _)| s));
    let neben = orte.ordner.join(&eigenes);
    wo.retain(|p, voll| *p == eigenes || *voll != neben);
    let alle: Vec<String> = wo.keys().cloned().collect();
    let da: HashSet<&str> = alle.iter().map(String::as_str).collect();
    let text = |p: &str| wo.get(p).and_then(|p| lesen(p).ok()).map(|t| t.text).unwrap_or_default();
    let ziel = |roh: &str| -> Option<String> { [roh.to_owned(), format!("{roh}.tex")].into_iter().find(|p| da.contains(p.as_str())) };

    let ganz = text(haupt);
    let Some(ab) = ganz.find("\\begin{document}") else { return Ok(vec![]) };
    let vorspann = &ganz[..ab];
    // Beamer liest Folien als Argument, die anderen merken sich Bilder schon selbst.
    let klasse = vorspann.find("\\documentclass").map(|n| vorspann[n..].lines().next().unwrap_or("")).unwrap_or("");
    if ["beamer", "standalone", "subfiles", "ltxdoc"].iter().any(|k| klasse.contains(k)) || ["{memoize}", "tikzexternalize", "\\includeonly"].iter().any(|k| vorspann.contains(k)) {
        return Ok(vec![]);
    }

    let mut festes = format!("{dazu}\n{}", schlicht(vorspann));
    let mut besucht = HashSet::from([haupt.to_owned()]);
    let mut warten = durchsehen(vorspann).eingebunden;
    while let Some(roh) = warten.pop() {
        if let Some(p) = ziel(&roh) && besucht.insert(p.clone()) {
            let t = text(&p);
            warten.extend(durchsehen(&t).eingebunden);
            festes.push_str(&schlicht(&t));
        }
    }
    for p in alle.iter().filter(|p| [".sty", ".cls", ".tikz", ".def", ".cfg"].iter().any(|e| p.to_lowercase().ends_with(e))) {
        festes.push_str(&schlicht(&text(p)));
    }

    let mut gefunden = Vec::new();
    let mut hier = String::new();
    // Zeilen zählen ab dem Anfang der Datei, deshalb den Vorspann durch Leerzeilen ersetzen.
    let mut warten = vec![(haupt.to_owned(), "\n".repeat(vorspann.matches('\n').count()) + &ganz[ab..])];
    while let Some((datei, t)) = warten.pop() {
        let d = durchsehen(&t);
        hier.push_str(&d.festlegungen);
        // Umgekehrt, damit die Reihenfolge im Dokument bleibt.
        for roh in d.eingebunden.iter().rev() {
            if let Some(p) = ziel(roh) && besucht.insert(p.clone()) {
                let t = text(&p);
                warten.push((p, t));
            }
        }
        if !datei.contains(['#', '%', '{', '}', '\\', '^']) {
            gefunden.extend(d.diagramme.into_iter().map(|(von, bis, k)| (datei.clone(), von, bis, k)));
        }
    }

    // Bilder und Daten zählen nur für die Diagramme, die sie benutzen. Was eine Definition nennt, zählt für alle.
    let mut abdruecke = HashMap::<&str, String>::new();
    let mut benutzt = |t: &str| -> Vec<(&str, String)> {
        gemeint(t, &alle, &eigenes).into_iter().map(|p| (p, abdruecke.entry(p).or_insert_with(|| abdruck(&wo[p])).clone())).collect()
    };
    let hier = schlicht(&hier);
    let fuer_alle = benutzt(&format!("{festes}\n{hier}"));
    let salz = hash(|h| (LAYER, &festes, &hier, &fuer_alle).hash(h));
    let mut wie_oft = HashMap::<(String, String), u32>::new();
    Ok(gefunden
        .into_iter()
        .map(|(datei, von, bis, k)| {
            let k = schlicht(&k);
            let daten = benutzt(&k);
            let nr = wie_oft.entry((datei.clone(), k.clone())).or_default();
            *nr += 1;
            let schluessel = hash(|h| (&salz, &datei, &k, *nr, &daten).hash(h));
            Diagramm { datei, von, bis, schluessel }
        })
        .collect())
}

/// Fehlerzeilen der Form `datei:zeile: Meldung`.
fn fehlerstellen(log: &str) -> impl Iterator<Item = (&str, usize)> {
    log.lines().filter_map(|z| {
        let (vorn, _) = z.split_once(": ")?;
        let (datei, zeile) = vorn.rsplit_once(':')?;
        // `../` steht vor Dateien, die TeX ab dem Projektordner gefunden hat.
        Some((datei.trim_start_matches("./").trim_start_matches("../"), zeile.parse().ok()?))
    })
}

pub enum Vorbereitet {
    /// Mit diesen Befehlen vor der Hauptdatei kompilieren.
    Mit(String),
    Ohne,
    /// Der Lauf brach ab, sein Protokoll sagt warum. Ein zweiter Versuch brächte dasselbe.
    Gescheitert(Ende),
}

/// Was ein Aufnahmelauf ergeben hat.
#[derive(Default)]
struct Ausbeute {
    fertig: Vec<(String, Gemerkt)>,
    nie: Vec<String>,
}

pub struct Gedaechtnis<'a> {
    pub tex: &'a Tex,
    pub orte: &'a Orte,
    pub programm: &'static str,
}

impl Gedaechtnis<'_> {
    fn ordner(&self) -> PathBuf {
        self.orte.ordner.join(".texwell").join("gemerkt")
    }

    fn laden(&self) -> Verzeichnis {
        let mut v: Verzeichnis = fs::read(self.ordner().join("verzeichnis.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let ordner = self.ordner();
        v.fertig.retain(|_, g| ordner.join(&g.archiv).is_file());
        v
    }

    fn sichern(&self, v: &Verzeichnis) -> std::io::Result<()> {
        fs::create_dir_all(self.ordner())?;
        atomar(&self.ordner().join("verzeichnis.json"), &serde_json::to_vec(v)?)
    }

    pub fn vergessen(&self) {
        let _sperre = sperren();
        let _ = fs::remove_dir_all(self.ordner());
    }

    fn finden(&self) -> Ergebnis<Vec<Diagramm>> {
        finden(self.orte, &format!("{} {}", self.programm, self.tex.wurzel.display()))
    }

    fn anweisung(&self, datei: &str) -> String {
        format!("\\input{{.texwell/gemerkt/{datei}}}")
    }

    /// Schreibt die Liste der gemerkten Diagramme und nimmt vorher neue auf, wenn es sich lohnt.
    pub fn vorbereiten(&self, vorspann: (&Option<String>, &str), abbruch: &Abbruch, hoechstens: Duration, melden: &dyn Fn(String), balken: &Balken) -> Ergebnis<Vorbereitet> {
        let diagramme = self.finden()?;
        if diagramme.is_empty() {
            return Ok(Vorbereitet::Ohne);
        }
        let _sperre = sperren();
        let mut v = self.laden();
        v.lauf += 1;
        let neu: Vec<_> = diagramme.iter().filter(|d| !v.fertig.contains_key(&d.schluessel) && !v.nie.contains_key(&d.schluessel)).cloned().collect();
        // Einzelne zeichnet der Lauf selbst, danach nimmt `nebenher` sie auf.
        if neu.len() >= VIELE {
            abbruch.schonen(true);
            melden(format!("Zeichnet {} Diagramme, danach geht es schneller", neu.len()));
            let ausbeute = balken.zusaetzlich(neu.len(), || self.aufnehmen(vorspann, &v, &diagramme, &neu, abbruch, hoechstens, |s| balken.lesen(s), None));
            abbruch.schonen(false);
            match ausbeute? {
                Ok(a) => self.eintragen(&mut v, a)?,
                Err(ende) => return Ok(Vorbereitet::Gescheitert(ende)),
            }
        }
        let lauf = v.lauf;
        for d in &diagramme {
            if let Some(g) = v.fertig.get_mut(&d.schluessel) {
                g.zuletzt = lauf;
            }
            if let Some(n) = v.nie.get_mut(&d.schluessel) {
                *n = lauf;
            }
        }
        self.aufraeumen(&mut v);
        let zeilen = diagramme.iter().filter_map(|d| {
            let g = v.fertig.get(&d.schluessel)?;
            Some(format!("\\twfertig{{{}}}{{{}}}{{{{{}}}{{.texwell/gemerkt/{}}}{{{}}}{{{}}}{{{}}}{{{}}}{{{}}}}}\n", d.datei, d.von, d.schluessel, g.archiv, g.seite, g.breite, g.hoehe, g.tiefe, g.umstand))
        });
        let liste = format!("{LAYER}{}", zeilen.collect::<String>());
        self.sichern(&v).map_err(|e| fehler("Die gemerkten Diagramme ließen sich nicht speichern", e))?;
        let ziel = self.ordner().join("liste.tex");
        // Unverändert lassen, sonst hält latexmk das Dokument für geändert.
        if fs::read(&ziel).ok().as_deref() != Some(liste.as_bytes()) {
            atomar(&ziel, liste.as_bytes()).map_err(|e| fehler("Die gemerkten Diagramme ließen sich nicht speichern", e))?;
        }
        Ok(Vorbereitet::Mit(self.anweisung("liste.tex")))
    }

    /// Gleich sichern: Auch wenn dieser Lauf überholt ist, war das Zeichnen nicht umsonst.
    fn eintragen(&self, v: &mut Verzeichnis, a: Ausbeute) -> Ergebnis<()> {
        for (s, g) in a.fertig {
            v.fertig.insert(s, Gemerkt { zuletzt: v.lauf, ..g });
        }
        for s in a.nie {
            v.nie.insert(s, v.lauf);
        }
        self.sichern(v).map_err(|e| fehler("Die gemerkten Diagramme ließen sich nicht speichern", e))
    }

    /// Nimmt nach einem guten Lauf die wenigen Diagramme auf, die sich geändert haben. In einem
    /// eigenen Ordner, damit der nächste Lauf nicht darauf warten muss.
    pub fn nebenher(&self, vorspann: (&Option<String>, &str), abbruch: &Abbruch, hoechstens: Duration) -> Ergebnis<()> {
        let diagramme = self.finden()?;
        let v = {
            let _sperre = sperren();
            self.laden()
        };
        let neu: Vec<_> = diagramme.iter().filter(|d| !v.fertig.contains_key(&d.schluessel) && !v.nie.contains_key(&d.schluessel)).cloned().collect();
        if neu.is_empty() || neu.len() >= VIELE || abbruch.ist_ab() {
            return Ok(());
        }
        let bau = self.ordner().join(BAU);
        fs::create_dir_all(&bau).map_err(|e| fehler("Die Diagramme ließen sich nicht vorbereiten", e))?;
        self.orte.spiegeln(&bau)?;
        let ausbeute = self.aufnehmen(vorspann, &v, &diagramme, &neu, abbruch, hoechstens, |_| {}, Some(&bau));
        if let Ok(Ok(a)) = ausbeute && !abbruch.ist_ab() {
            let _sperre = sperren();
            self.eintragen(&mut self.laden(), a)?;
        }
        let _ = fs::remove_dir_all(&bau);
        Ok(())
    }

    fn aufraeumen(&self, v: &mut Verzeichnis) {
        let mut alter: Vec<_> = v.fertig.values().map(|g| g.zuletzt).collect();
        alter.sort_unstable_by(|a, b| b.cmp(a));
        if let Some(&grenze) = alter.get(AUFHEBEN) {
            v.fertig.retain(|_, g| g.zuletzt > grenze || g.zuletzt == v.lauf);
        }
        let lauf = v.lauf;
        v.nie.retain(|_, n| *n + 50 > lauf);
        let gebraucht: HashSet<_> = v.fertig.values().map(|g| g.archiv.clone()).collect();
        for e in fs::read_dir(self.ordner()).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            // Ganz neue können gerade erst nebenher entstanden und noch nicht eingetragen sein.
            let frisch = e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|t| t < Duration::from_secs(60)));
            if name.starts_with("bilder-") && !frisch && !gebraucht.contains(&name) {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    /// Ein Lauf, der jedes neue Diagramm zusätzlich als eigene Seite ausgibt. `Err` innen: TeX brach ab.
    /// `bau`: eigener Ordner für alles, was dabei entsteht. Sonst neben den üblichen Hilfsdateien.
    #[allow(clippy::too_many_arguments)]
    fn aufnehmen(&self, (format, start): (&Option<String>, &str), v: &Verzeichnis, alle: &[Diagramm], neu: &[Diagramm], abbruch: &Abbruch, hoechstens: Duration, lesen: impl Fn(&[u8]), bau: Option<&Path>) -> Ergebnis<Result<Ausbeute, Ende>> {
        let io = |e| fehler("Die Diagramme ließen sich nicht vorbereiten", e);
        let ordner = self.ordner();
        fs::create_dir_all(&ordner).map_err(io)?;
        let mut liste = LAYER.to_owned() + "\\immediate\\openout\\csname tw@aus\\endcsname=texwell-diagramme.idx\\relax\n";
        for d in neu {
            liste += &format!("\\twneu{{{}}}{{{}}}{{{}}}\n", d.datei, d.von, d.schluessel);
        }
        for d in alle {
            if let Some(g) = v.fertig.get(&d.schluessel) {
                liste += &format!("\\twfertig{{{}}}{{{}}}{{{{{}}}{{.texwell/gemerkt/{}}}{{{}}}{{{}}}{{{}}}{{{}}}{{{}}}}}\n", d.datei, d.von, d.schluessel, g.archiv, g.seite, g.breite, g.hoehe, g.tiefe, g.umstand);
            }
        }
        let (aufnahme, wohin) = if bau.is_some() { (format!("{BAU}/aufnahme.tex"), format!(".texwell/gemerkt/{BAU}")) } else { ("aufnahme.tex".into(), ".texwell".to_owned()) };
        atomar(&ordner.join(&aufnahme), liste.as_bytes()).map_err(io)?;
        let hilfs = |endung: &str| self.orte.ordner.join(&wohin).join(format!("{}.{endung}", self.orte.stamm));
        let pdf = hilfs("pdf");
        let index = self.orte.ordner.join(&wohin).join("texwell-diagramme.idx");
        for alt in [&pdf, &index] {
            // Dieses PDF enthält Zusatzseiten. Ohne Datei baut latexmk es sicher neu.
            let _ = fs::remove_file(alt);
        }
        let mut befehl = self.tex.befehl(self.programm);
        super::umgebung(&mut befehl, self.orte);
        befehl.args(format).args(["-no-shell-escape", "-interaction=nonstopmode", "-file-line-error"]).arg(format!("-output-directory={wohin}"));
        befehl.arg(format!("-jobname={}", self.orte.stamm)).arg(format!("{}{start}\\input{{{}}}", self.anweisung(&aufnahme), self.orte.name));
        let mut ende = ausfuehren_mit(&mut befehl, Some(abbruch), hoechstens, |_| {}, lesen).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
        let log = super::text(&hilfs("log"));
        if !pdf.is_file() || !log.contains("Output written on") {
            ende.ok = false;
            return Ok(Err(ende));
        }
        let lauf = bau.unwrap_or(&ordner).join("lauf.pdf");
        fs::rename(&pdf, &lauf).map_err(io)?;
        // Ohne eigene Notizen liest latexmk sonst dieses Protokoll und erwartet das PDF daraus.
        let _ = fs::remove_file(hilfs("log"));

        // Wer während des Laufs geschrieben hat, hat womöglich Zeilen verschoben.
        let jetzt = self.finden()?;
        let stellen: Vec<_> = fehlerstellen(&log).collect();
        let neue: HashMap<_, _> = neu.iter().map(|d| (d.schluessel.as_str(), d)).collect();
        let mut gut = Vec::<(&str, u32, [&str; 4])>::new();
        let mut doppelt = HashSet::new();
        let inhalt = super::text(&index);
        for z in inhalt.lines() {
            let t: Vec<_> = z.splitn(6, '|').collect();
            let [s, seite, breite, hoehe, tiefe, umstand] = t[..] else { continue };
            let (Some(d), Ok(seite)) = (neue.get(s), seite.parse()) else { continue };
            let sauber = jetzt.contains(d) && !stellen.iter().any(|(p, z)| *p == d.datei && (d.von..=d.bis).contains(z));
            if gut.iter().any(|g| g.0 == s) {
                doppelt.insert(s);
            } else if sauber && !umstand.contains(['%', '#', '{', '}', '\\']) {
                gut.push((s, seite, [breite, hoehe, tiefe, umstand]));
            }
        }
        gut.retain(|g| !doppelt.contains(g.0));

        let archiv = format!("bilder-{}.pdf", hash(|h| (v.lauf, std::time::SystemTime::now()).hash(h)));
        let mut geklappt = gut.is_empty();
        if !gut.is_empty() {
            geklappt = self.archivieren(&lauf, &archiv, gut.iter().map(|g| g.1), abbruch)?;
        }
        let _ = fs::remove_file(&lauf);
        if !geklappt {
            // Nichts verloren: Dann wird eben jedes Mal gezeichnet.
            gut.clear();
        }
        let mut aus = Ausbeute::default();
        for (i, (s, _, [breite, hoehe, tiefe, umstand])) in gut.iter().enumerate() {
            let g = Gemerkt { archiv: archiv.clone(), seite: i as u32 + 1, breite: (*breite).into(), hoehe: (*hoehe).into(), tiefe: (*tiefe).into(), umstand: (*umstand).into(), zuletzt: v.lauf };
            aus.fertig.push(((*s).to_owned(), g));
        }
        if !abbruch.ist_ab() {
            aus.nie = neu.iter().filter(|d| jetzt.contains(d) && !gut.iter().any(|g| g.0 == d.schluessel)).map(|d| d.schluessel.clone()).collect();
        }
        Ok(Ok(aus))
    }

    /// Behält vom Wegwerf-PDF nur die Seiten mit Diagrammen.
    fn archivieren(&self, lauf: &Path, archiv: &str, seiten: impl Iterator<Item = u32>, abbruch: &Abbruch) -> Ergebnis<bool> {
        let ordner = lauf.parent().unwrap_or(lauf).to_path_buf();
        let name = archiv.trim_end_matches(".pdf");
        let mut text = String::from(
            "\\pdfoutput=1 \\pdfminorversion=7 \\pdfhorigin=0pt \\pdfvorigin=0pt \\hoffset=0pt \\voffset=0pt \\pdfsuppresswarningpagegroup=1\n\\def\\s#1{\\setbox0\\hbox{\\pdfximage page #1 mediabox {lauf.pdf}\\pdfrefximage\\pdflastximage}\\pdfpagewidth\\wd0 \\pdfpageheight\\ht0 \\csname tex_shipout:D\\endcsname\\box0 }\n",
        );
        for s in seiten {
            text += &format!("\\s{{{s}}}\n");
        }
        text += "\\csname @@end\\endcsname\n";
        let quelle = ordner.join(format!("{name}.tex"));
        fs::write(&quelle, text).map_err(|e| fehler("Die Diagramme ließen sich nicht ablegen", e))?;
        let mut befehl = self.tex.befehl("pdflatex.exe");
        befehl.current_dir(&ordner).args(["-interaction=batchmode", "-halt-on-error", name]);
        let ende = ausfuehren(&mut befehl, Some(abbruch), Duration::from_secs(120), |_| {}).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
        for rest in ["tex", "log", "aux"] {
            let _ = fs::remove_file(ordner.join(format!("{name}.{rest}")));
        }
        let fertig = self.ordner().join(archiv);
        Ok(ende.ok && ordner.join(archiv).is_file() && (ordner.join(archiv) == fertig || fs::rename(ordner.join(archiv), fertig).is_ok()))
    }

    /// Nach dem Lauf: Diagramme vergessen, deren Umgebung sich geändert hat, etwa die Textbreite.
    pub fn nachbereiten(&self, log: &str) {
        let alt: Vec<_> = log.lines().filter_map(|z| z.strip_prefix("TWALT ")).collect();
        if alt.is_empty() {
            return;
        }
        let _sperre = sperren();
        let mut v = self.laden();
        for s in alt.into_iter().collect::<HashSet<_>>() {
            v.fertig.remove(s);
            let n = v.unpassend.entry(s.to_owned()).or_default();
            *n += 1;
            if *n > 2 {
                v.nie.insert(s.to_owned(), v.lauf);
            }
        }
        let _ = self.sichern(&v);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn projekt(teile: &[(&str, &str)]) -> tempfile::TempDir {
        let t = tempfile::tempdir().unwrap();
        for (p, text) in teile {
            fs::create_dir_all(t.path().join(p).parent().unwrap()).unwrap();
            fs::write(t.path().join(p), text).unwrap();
        }
        t
    }
    const HAUPT: &str = "\\documentclass{article}\n\\input{vor}\n\\begin{document}\n\\input{k/eins}\n\\end{document}\n";
    const KAPITEL: &str = "Text\n\\begin{figure}\n  \\begin{tikzpicture}[a]\n    \\draw plot table {x.dat}; % \\ref{egal}\n  \\end{tikzpicture}\\hfill\n\\end{figure}\n";

    #[test]
    fn findet_diagramme_und_ihre_abhaengigkeiten() {
        let t = projekt(&[("main.tex", HAUPT), ("vor.tex", "\\tikzset{a/.style={red}}\n"), ("k/eins.tex", KAPITEL.replace(" % \\ref{egal}", "").as_str()), ("x.dat", "1 2\n"), ("notiz.txt", "a")]);
        let hol = || finden(&Orte::neu(t.path(), "main.tex").unwrap(), "").unwrap();
        let alt = hol();
        assert_eq!((alt.len(), alt[0].datei.as_str(), alt[0].von, alt[0].bis), (1, "k/eins.tex", 3, 5));
        let geaendert = |pfad: &str, text: &str, anders: bool| {
            let vorher = fs::read(t.path().join(pfad)).unwrap();
            fs::write(t.path().join(pfad), text).unwrap();
            assert_eq!(hol()[0].schluessel != alt[0].schluessel, anders, "{pfad}: {text}");
            fs::write(t.path().join(pfad), vorher).unwrap();
        };
        let kapitel = fs::read_to_string(t.path().join("k/eins.tex")).unwrap();
        geaendert("k/eins.tex", &format!("Mehr\n\nText\n{kapitel}"), false);
        geaendert("k/eins.tex", &format!("\\tikzset{{\n b/.style={{blue}}}}\n{kapitel}"), true);
        geaendert("k/eins.tex", &kapitel.replace("plot", "plot[smooth]"), true);
        geaendert("notiz.txt", "ganz anders", false);
        geaendert("vor.tex", "\\tikzset{a/.style={blue}}\n", true);
        fs::write(t.path().join("x.dat"), "1 2\n3 4\n").unwrap();
        assert_ne!(hol()[0].schluessel, alt[0].schluessel, "Daten");
    }

    /// Ein Commit legt das PDF des Dokuments neu ab. Das darf kein einziges Diagramm neu zeichnen.
    #[test]
    fn jedes_diagramm_haengt_nur_an_seinen_dateien() {
        let bild = |k: &str| format!("\\begin{{tikzpicture}}\n{k}\n\\end{{tikzpicture}}\n");
        let text = format!(
            "\\documentclass{{a}}\n\\usepackage{{graphicx}}\n\\begin{{document}}\n{}{}{}{}{}{}\\end{{document}}\n",
            bild("\\draw (0,0);"),
            bild("\\node {\\includegraphics[width={2cm}]{foto}};"),
            bild("\\addplot table[x=t] {daten/a.dat};"),
            bild("\\foreach \\i in {1,2} \\addplot table {daten/\\i.dat};"),
            bild("\\node {\\includegraphics{\\bild}};"),
            bild("\\draw (0,1) node {\\ref{x}};"),
        );
        let t = projekt(&[("main.tex", &text), ("main.pdf", "1"), ("bilder/foto.png", "1"), ("anderes.pdf", "1"), ("daten/a.dat", "1"), ("daten/1.dat", "1")]);
        let hol = || finden(&Orte::neu(t.path(), "main.tex").unwrap(), "").unwrap().into_iter().map(|d| d.schluessel).collect::<Vec<_>>();
        let alt = hol();
        assert_eq!(alt.len(), 5);
        let anders = |pfad: &str, inhalt: &str| {
            let vorher = fs::read(t.path().join(pfad)).unwrap();
            fs::write(t.path().join(pfad), inhalt).unwrap();
            let neu = hol();
            fs::write(t.path().join(pfad), vorher).unwrap();
            (0..5).filter(|i| neu[*i] != alt[*i]).collect::<Vec<_>>()
        };
        let nichts: [usize; 0] = [];
        assert_eq!(anders("main.pdf", "2"), nichts);
        assert_eq!(anders("daten/a.dat", "1"), nichts, "neu geschrieben, aber gleich");
        assert_eq!(anders("bilder/foto.png", "2"), [1, 4]);
        assert_eq!(anders("anderes.pdf", "2"), [4]);
        assert_eq!(anders("daten/a.dat", "2"), [2, 3]);
        assert_eq!(anders("daten/1.dat", "2"), [3]);
        assert_eq!(anders("main.tex", &text.replace("(0,1)", "(0,2)")), nichts, "ein nicht merkbares stört die anderen nicht");
        assert_eq!(anders("main.tex", &text.replace("(0,1)", "(0,2) \\setcounter{a}{1}")), [0, 1, 2, 3, 4], "außer es wirkt weiter");
        assert_eq!(anders("main.tex", &text.replace("\\draw (0,0);", "    \\draw  (0,0); % Notiz")), [0], "ein Kommentar verbindet Zeilen");
        assert_eq!(anders("main.tex", &text.replace("\\draw (0,0);", "\t\\draw\n   (0,0);")), nichts, "nur eingerückt und umbrochen");
        assert_eq!(anders("main.tex", &text.replace("\\begin{document}", "\\newcommand{\\b}[1]{\\includegraphics{x/#1}}\n\\begin{document}")).len(), 5);
    }

    #[test]
    fn gleich_ist_nur_was_tex_gleich_liest() {
        let gleich = |a: &str, b: &str| schlicht(a) == schlicht(b);
        assert!(gleich("a  b\n   c\t\\foo   d", " a b c \\foo\nd"));
        assert!(gleich("a%x\n  b", "a% ganz anders\nb"));
        assert!(gleich("50\\% a", "50\\%  a"));
        for (a, b) in [("a\n\nb", "a\nb"), ("a%\nb", "a\nb"), ("\\foo%\nbar", "\\foobar"), ("ab", "a b"), ("a\\ b", "a\\b"), ("50\\% a", "50\\% b"), ("\\\\% a\nc", "\\\\ a\nc"), ("a\\\nb", "a\\b")] {
            assert!(!gleich(a, b), "{a:?} {b:?}");
        }
        assert!(!gleich("\\catcode32=12 a  b", "\\catcode32=12 a b"));
    }

    #[test]
    fn unsicheres_wird_immer_gezeichnet() {
        let bild = "\\begin{tikzpicture}\n\\draw (0,0);\n\\end{tikzpicture}\n";
        let zahl = |text: &str| durchsehen(text).diagramme.len();
        assert_eq!(zahl(bild), 1);
        assert_eq!(zahl(&bild.replace("(0,0)", "(0,0) node {$\\theta$}")), 1);
        for anders in ["\\ref{a}", "\\cref{a}", "\\cite{a}", "\\thepage", "\\label{x}", "\\input{y}", "[remember picture]", "\\tcb@x"] {
            assert_eq!(zahl(&bild.replace("(0,0)", anders)), 0, "{anders}");
        }
        assert_eq!(zahl(&format!("\\resizebox{{1cm}}{{!}}{{\n{bild}}}")), 0, "Argument");
        assert_eq!(zahl(&format!("\\foreach \\t in {{1,2}}{{\n{bild}}}")), 0, "Schleife");
        assert_eq!(zahl(&format!("\\begin{{align}}\n{bild}\\end{{align}}")), 0);
        assert_eq!(zahl(&format!("\\begin{{lstlisting}}\n{bild}\\end{{lstlisting}}\n{bild}")), 1);
        assert_eq!(zahl(&format!("\\verb|{{| und \\{{ 5\\% \\verb+}}+\n{bild}")), 1);
        assert_eq!(zahl(&format!("Text {bild}")), 0, "nicht allein auf der Zeile");
        assert_eq!(zahl("\\begin{tikzpicture}\n% \\end{tikzpicture}\n\\end{tikzpicture}"), 0);
        assert_eq!(zahl(&bild.replace('\\', "%\\")), 0);
    }
}
