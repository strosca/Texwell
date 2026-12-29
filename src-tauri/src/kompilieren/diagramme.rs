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
use crate::dateien::{Eintrag, Ergebnis, atomar, baum, fehler, lesen};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    time::Duration,
};

const LAYER: &str = include_str!("diagramme.tex");
/// Ab so vielen neuen Diagrammen lohnt der eigene Lauf sofort.
const VIELE: usize = 4;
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
    /// Beim letzten Lauf schon da, aber noch nicht gemerkt.
    gesehen: HashSet<String>,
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
                        } else {
                            d.festlegungen.push_str(koerper); // kann global wirken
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

fn dateien(liste: Vec<Eintrag>, aus: &mut Vec<String>) {
    for e in liste {
        match e.kinder {
            Some(k) => dateien(k, aus),
            None => aus.push(e.pfad),
        }
    }
}

/// Findet alle Diagramme, die sich merken lassen, samt Schlüssel. Pfade ab dem Ordner der Hauptdatei.
pub fn finden(ordner: &Path, haupt: &str, dazu: &str) -> Ergebnis<Vec<Diagramm>> {
    let mut alle = Vec::new();
    dateien(baum(ordner)?, &mut alle);
    let da: HashSet<&str> = alle.iter().map(String::as_str).collect();
    let text = |p: &str| lesen(&ordner.join(p)).map(|t| t.text).unwrap_or_default();
    let ziel = |roh: &str| -> Option<String> { [roh.to_owned(), format!("{roh}.tex")].into_iter().find(|p| da.contains(p.as_str())) };

    let ganz = text(haupt);
    let Some(ab) = ganz.find("\\begin{document}") else { return Ok(vec![]) };
    let vorspann = &ganz[..ab];
    // Beamer liest Folien als Argument, die anderen merken sich Bilder schon selbst.
    let klasse = vorspann.find("\\documentclass").map(|n| vorspann[n..].lines().next().unwrap_or("")).unwrap_or("");
    if ["beamer", "standalone", "subfiles", "ltxdoc"].iter().any(|k| klasse.contains(k)) || ["{memoize}", "tikzexternalize", "\\includeonly"].iter().any(|k| vorspann.contains(k)) {
        return Ok(vec![]);
    }

    let mut festes = format!("{dazu}\n{vorspann}");
    let mut besucht = HashSet::from([haupt.to_owned()]);
    let mut warten = durchsehen(vorspann).eingebunden;
    while let Some(roh) = warten.pop() {
        if let Some(p) = ziel(&roh) && besucht.insert(p.clone()) {
            let t = text(&p);
            warten.extend(durchsehen(&t).eingebunden);
            festes.push_str(&t);
        }
    }
    for p in alle.iter().filter(|p| [".sty", ".cls", ".tikz", ".def", ".cfg"].iter().any(|e| p.to_lowercase().ends_with(e))) {
        festes.push_str(&text(p));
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

    // Daten zählen mit, sobald ihre Endung irgendwo in einem Diagramm oder einer Definition vorkommt.
    let koerper: String = gefunden.iter().map(|g| g.3.as_str()).collect::<String>() + &hier;
    let mit_bildern = koerper.contains("graphics") || koerper.contains("pgfimage");
    let mut daten = Vec::new();
    for p in &alle {
        let Some(endung) = Path::new(p).extension().map(|e| e.to_string_lossy().to_lowercase()) else { continue };
        if ["tex", "ltx", "bib"].contains(&endung.as_str()) {
            continue;
        }
        let bild = ["png", "jpg", "jpeg", "pdf", "eps"].contains(&endung.as_str());
        let punkt = format!(".{endung}");
        if (bild && mit_bildern) || (!bild && (koerper.contains(&punkt) || festes.contains(&punkt))) {
            let m = fs::metadata(ordner.join(p)).ok();
            daten.push((p, m.as_ref().map(|m| m.len()), m.and_then(|m| m.modified().ok())));
        }
    }
    let salz = hash(|h| (LAYER, &festes, &hier, &daten).hash(h));
    let mut wie_oft = HashMap::<(String, String), u32>::new();
    Ok(gefunden
        .into_iter()
        .map(|(datei, von, bis, k)| {
            let nr = wie_oft.entry((datei.clone(), k.clone())).or_default();
            *nr += 1;
            let schluessel = hash(|h| (&salz, &datei, &k, *nr).hash(h));
            Diagramm { datei, von, bis, schluessel }
        })
        .collect())
}

/// Fehlerzeilen der Form `datei:zeile: Meldung`.
fn fehlerstellen(log: &str) -> impl Iterator<Item = (&str, usize)> {
    log.lines().filter_map(|z| {
        let (vorn, _) = z.split_once(": ")?;
        let (datei, zeile) = vorn.rsplit_once(':')?;
        Some((datei.trim_start_matches("./"), zeile.parse().ok()?))
    })
}

pub enum Vorbereitet {
    /// Mit diesen Befehlen vor der Hauptdatei kompilieren.
    Mit(String),
    Ohne,
    /// Der Lauf brach ab, sein Protokoll sagt warum. Ein zweiter Versuch brächte dasselbe.
    Gescheitert(Ende),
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
        let _ = fs::remove_dir_all(self.ordner());
    }

    fn finden(&self) -> Ergebnis<Vec<Diagramm>> {
        finden(&self.orte.ordner, &self.orte.name, &format!("{} {}", self.programm, self.tex.wurzel.display()))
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
        let mut v = self.laden();
        v.lauf += 1;
        let neu: Vec<_> = diagramme.iter().filter(|d| !v.fertig.contains_key(&d.schluessel) && !v.nie.contains_key(&d.schluessel)).cloned().collect();
        // Woran der Nutzer gerade arbeitet, ändert sich gleich wieder. Aufgenommen wird erst, was gleich blieb.
        if neu.len() >= VIELE || neu.iter().any(|d| v.gesehen.contains(&d.schluessel)) {
            if neu.len() >= VIELE {
                abbruch.schonen(true);
                melden(format!("Zeichnet {} Diagramme, danach geht es schneller", neu.len()));
            }
            let fertig = balken.zusaetzlich(neu.len(), || self.aufnehmen(vorspann, &mut v, &diagramme, &neu, abbruch, hoechstens, balken));
            abbruch.schonen(false);
            if let Some(ende) = fertig? {
                return Ok(Vorbereitet::Gescheitert(ende));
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
        v.gesehen = diagramme.iter().map(|d| d.schluessel.clone()).filter(|s| !v.fertig.contains_key(s)).collect();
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
            if name.starts_with("bilder-") && !gebraucht.contains(&name) {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    /// Ein Lauf, der jedes neue Diagramm zusätzlich als eigene Seite ausgibt. `Some`: TeX brach ab.
    #[allow(clippy::too_many_arguments)]
    fn aufnehmen(&self, (format, start): (&Option<String>, &str), v: &mut Verzeichnis, alle: &[Diagramm], neu: &[Diagramm], abbruch: &Abbruch, hoechstens: Duration, balken: &Balken) -> Ergebnis<Option<Ende>> {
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
        atomar(&ordner.join("aufnahme.tex"), liste.as_bytes()).map_err(io)?;
        let pdf = self.orte.hilfs("pdf");
        let index = self.orte.ordner.join(".texwell").join("texwell-diagramme.idx");
        for alt in [&pdf, &index] {
            // Dieses PDF enthält Zusatzseiten. Ohne Datei baut latexmk es sicher neu.
            let _ = fs::remove_file(alt);
        }
        let mut befehl = self.tex.befehl(self.programm);
        super::umgebung(&mut befehl, self.orte);
        befehl.args(format).args(["-no-shell-escape", "-interaction=nonstopmode", "-file-line-error", "-output-directory=.texwell"]);
        befehl.arg(format!("-jobname={}", self.orte.stamm)).arg(format!("{}{start}\\input{{{}}}", self.anweisung("aufnahme.tex"), self.orte.name));
        let mut ende = ausfuehren_mit(&mut befehl, Some(abbruch), hoechstens, |_| {}, |s| balken.lesen(s)).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
        let log = super::text(&self.orte.hilfs("log"));
        if !pdf.is_file() || !log.contains("Output written on") {
            ende.ok = false;
            return Ok(Some(ende));
        }
        let lauf = ordner.join("lauf.pdf");
        fs::rename(&pdf, &lauf).map_err(io)?;
        // Ohne eigene Notizen liest latexmk sonst dieses Protokoll und erwartet das PDF daraus.
        let _ = fs::remove_file(self.orte.hilfs("log"));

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
        for (i, (s, _, [breite, hoehe, tiefe, umstand])) in gut.iter().enumerate() {
            let g = Gemerkt { archiv: archiv.clone(), seite: i as u32 + 1, breite: (*breite).into(), hoehe: (*hoehe).into(), tiefe: (*tiefe).into(), umstand: (*umstand).into(), zuletzt: v.lauf };
            v.fertig.insert((*s).to_owned(), g);
        }
        if !abbruch.ist_ab() {
            for d in neu.iter().filter(|d| jetzt.contains(d) && !v.fertig.contains_key(&d.schluessel)) {
                v.nie.insert(d.schluessel.clone(), v.lauf);
            }
        }
        // Gleich sichern: Auch wenn dieser Lauf überholt ist, war das Zeichnen nicht umsonst.
        self.sichern(v).map_err(io)?;
        Ok(None)
    }

    /// Behält vom Wegwerf-PDF nur die Seiten mit Diagrammen.
    fn archivieren(&self, lauf: &Path, archiv: &str, seiten: impl Iterator<Item = u32>, abbruch: &Abbruch) -> Ergebnis<bool> {
        let ordner = self.ordner();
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
        befehl.current_dir(lauf.parent().unwrap_or(&ordner)).args(["-interaction=batchmode", "-halt-on-error", name]);
        let ende = ausfuehren(&mut befehl, Some(abbruch), Duration::from_secs(120), |_| {}).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
        for rest in ["tex", "log", "aux"] {
            let _ = fs::remove_file(ordner.join(format!("{name}.{rest}")));
        }
        Ok(ende.ok && ordner.join(archiv).is_file())
    }

    /// Nach dem Lauf: Diagramme vergessen, deren Umgebung sich geändert hat, etwa die Textbreite.
    pub fn nachbereiten(&self, log: &str) {
        let alt: Vec<_> = log.lines().filter_map(|z| z.strip_prefix("TWALT ")).collect();
        if alt.is_empty() {
            return;
        }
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
        let hol = || finden(t.path(), "main.tex", "").unwrap();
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
