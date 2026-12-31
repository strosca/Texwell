//! Word-Dateien als LaTeX-Projekt. Pandoc zerlegt das Dokument, das LaTeX schreibt Texwell selbst (`latex.rs`).
//! Pandoc läuft als eigenes Programm auf diesem PC und ohne Zugriff auf Netz oder andere Dateien (`--sandbox`).

mod bilder;
mod latex;
#[cfg(test)]
mod tests;
mod zeichen;

use crate::{
    dateien::{Ergebnis, fehler},
    herunterladen::{Quelle, herunterladen},
    kompilieren::prozess::{Abbruch, ausfuehren},
    vorlagen::{einfacher_name, neuer_ordner},
};
use latex::{Bildwunsch, Vorgaben};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    io::{BufReader, Read},
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};

const VERSION: &str = "3.15";
const GROESSE: u64 = 46_261_717;
const PRUEFSUMME: &str = "e2a4ef90759932b574f4e4afcf624b7f8b9b14cbba8744e86266a9096d351247";
const FERTIG: &str = "texwell-fertig";
/// Ein einzelner Teil der Word-Datei, entpackt.
const MAX_TEIL: u64 = 512 * 1024 * 1024;
const ABGEBROCHEN: &str = "Abgebrochen.";

type Melder<'a> = &'a (dyn Fn(&str, Option<f64>) + Sync);

/// Es läuft immer nur ein Import.
#[derive(Default)]
pub struct Import {
    laufend: Mutex<()>,
    abbruch: Mutex<Abbruch>,
}

#[derive(Serialize, Debug)]
pub struct Ergebnisbericht {
    pfad: String,
    /// Was fehlt oder anders ist als in Word.
    hinweise: Vec<String>,
}

fn ort(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_local_data_dir().map(|o| o.join("pandoc").join(VERSION)).map_err(|e| fehler("Kein Datenordner", e))
}

fn eigenes(ort: &Path) -> Option<PathBuf> {
    let exe = ort.join(format!("pandoc-{VERSION}")).join("pandoc.exe");
    (ort.join(FERTIG).is_file() && exe.is_file()).then_some(exe)
}

/// `pandoc 3.15.1` am Anfang der Ausgabe. Ältere Fassungen erkennen Beschriftungen noch nicht.
fn neu_genug(ausgabe: &str) -> bool {
    let mut teile = ausgabe.lines().next().unwrap_or("").trim().trim_start_matches("pandoc.exe").trim_start_matches("pandoc").trim().split('.').map(|t| t.parse::<u32>().unwrap_or(0));
    teile.next() == Some(3) && teile.next() >= Some(15)
}

/// Ein Pandoc, das der Nutzer selbst eingerichtet hat.
fn vorhandenes() -> Option<PathBuf> {
    let mut ordner: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).filter(|p| p.is_absolute()).collect()).unwrap_or_default();
    ordner.extend(["LOCALAPPDATA", "ProgramFiles"].into_iter().filter_map(std::env::var_os).map(|o| PathBuf::from(o).join("Pandoc")));
    ordner.into_iter().map(|o| o.join("pandoc.exe")).filter(|p| p.is_file()).find(|p| ausfuehren(Command::new(p).arg("--version"), Some(&Abbruch::default()), Duration::from_secs(20), |_| {}).is_ok_and(|e| e.ok && neu_genug(&e.ausgabe)))
}

/// `ort` gehört Texwell allein. Fertig ist er erst, wenn alles entpackt ist.
fn einrichten(ort: &Path, abbruch: &Abbruch, melden: Melder) -> Ergebnis<PathBuf> {
    if let Some(p) = eigenes(ort).or_else(vorhandenes) {
        return Ok(p);
    }
    let alles = ort.parent().ok_or("Ungültiger Ort")?;
    // Reste einer abgebrochenen Einrichtung und ältere Versionen.
    if alles.exists() {
        fs::remove_dir_all(alles).map_err(|e| fehler("Reste einer früheren Einrichtung ließen sich nicht entfernen", e))?;
    }
    fs::create_dir_all(ort).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))?;
    let zip = alles.join("download.zip");
    let quelle = Quelle {
        adresse: format!("https://github.com/jgm/pandoc/releases/download/{VERSION}/pandoc-{VERSION}-windows-x86_64.zip"),
        groesse: GROESSE,
        pruefsumme: PRUEFSUMME,
        schritt: "Pandoc wird geladen",
        misslungen: "Pandoc ließ sich nicht laden. Dafür braucht Texwell einmal Internet und 300 MB freien Platz.",
    };
    let ergebnis = herunterladen(&quelle, &zip, abbruch, melden).and_then(|_| {
        melden("Pandoc wird entpackt", None);
        let nicht = |e: &dyn std::fmt::Display| fehler("Das Entpacken ist fehlgeschlagen", e);
        zip::ZipArchive::new(BufReader::new(fs::File::open(&zip).map_err(|e| nicht(&e))?)).and_then(|mut z| z.extract(ort)).map_err(|e| nicht(&e))?;
        fs::write(ort.join(FERTIG), "").map_err(|e| nicht(&e))
    });
    let _ = fs::remove_file(&zip);
    ergebnis?;
    eigenes(ort).ok_or_else(|| "Pandoc ist unvollständig. Bitte versuche es noch mal.".into())
}

struct Archiv(zip::ZipArchive<BufReader<fs::File>>);

impl Archiv {
    fn oeffnen(datei: &Path) -> Ergebnis<Self> {
        let mut leser = BufReader::new(fs::File::open(datei).map_err(|e| fehler("Die Word-Datei ist nicht lesbar", e))?);
        let mut anfang = [0; 4];
        let _ = leser.read(&mut anfang);
        if anfang == [0xd0, 0xcf, 0x11, 0xe0] {
            return Err("Diese Datei hat das alte Word-Format oder ist mit einem Passwort geschützt. Speichere sie in Word ohne Passwort als .docx.".into());
        }
        let archiv = zip::ZipArchive::new(leser).ok().filter(|z| z.index_for_name("word/document.xml").is_some());
        archiv.map(Self).ok_or_else(|| "Das ist keine lesbare Word-Datei (.docx).".into())
    }

    fn lesen(&mut self, name: &str) -> Option<Vec<u8>> {
        let mut aus = Vec::new();
        self.0.by_name(name).ok()?.take(MAX_TEIL).read_to_end(&mut aus).ok()?;
        Some(aus)
    }

    fn text(&mut self, name: &str) -> String {
        self.lesen(name).map_or(String::new(), |b| String::from_utf8_lossy(&b).into_owned())
    }
}

/// Der Wert eines Attributs hinter `ab`, noch im selben Element.
fn attribut<'a>(xml: &'a str, element: &str, name: &str) -> Option<&'a str> {
    let ab = &xml[xml.find(&format!("<{element} "))?..];
    let ab = &ab[..ab.find('>')?];
    let wert = &ab[ab.find(&format!(" {name}=\""))? + name.len() + 3..];
    wert.split('"').next()
}

/// Inhalt eines einfachen Elements, etwa `<dc:title>`.
fn inhalt(xml: &str, element: &str) -> Option<String> {
    let ab = &xml[xml.find(&format!("<{element}>"))? + element.len() + 2..];
    let roh = &ab[..ab.find("</")?];
    let text = roh.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&");
    Some(text.trim().to_string()).filter(|t| !t.is_empty())
}

/// Nummeriert Word die Überschriften? Das steht in der Formatvorlage „heading 1“ oder 2.
fn nummeriert(stile: &str) -> bool {
    stile.split("<w:style ").any(|s| {
        let s = s.split("</w:style>").next().unwrap_or("");
        let name = attribut(s, "w:name", "w:val").unwrap_or("").to_lowercase();
        matches!(name.as_str(), "heading 1" | "heading 2") && s.contains("<w:numPr>") && attribut(s, "w:numId", "w:val") != Some("0")
    })
}

fn sprache(stile: &str, text: &str) -> String {
    let kuerzel = attribut(stile, "w:lang", "w:val").or_else(|| attribut(text, "w:lang", "w:val")).unwrap_or("de");
    match kuerzel.get(..2).unwrap_or("de") {
        "en" if kuerzel == "en-GB" => "british",
        // Eine englische Word-Installation schreibt auch in deutsche Texte „en-US“.
        "en" if !deutsch(text) => "english",
        "fr" => "french",
        "es" => "spanish",
        "it" => "italian",
        "nl" => "dutch",
        _ => "ngerman",
    }
    .into()
}

fn deutsch(xml: &str) -> bool {
    let zahl = |w: [&str; 4]| w.iter().map(|w| xml.matches(&format!(" {w} ")).count()).sum::<usize>();
    zahl(["der", "die", "und", "ist"]) > zahl(["the", "of", "and", "is"])
}

/// Breite des Textes in Zoll. Word rechnet in Zwanzigsteln eines Punkts.
fn textbreite(xml: &str) -> f64 {
    let zahl = |e, n| attribut(xml, e, n).and_then(|w| w.parse::<f64>().ok());
    let breite = || Some((zahl("w:pgSz", "w:w")? - zahl("w:pgMar", "w:left")? - zahl("w:pgMar", "w:right")?) / 1440.0);
    breite().filter(|b| *b > 1.0).unwrap_or(6.3)
}

/// Was Pandoc stillschweigend auslässt, steht hier in Worten.
fn verluste(archiv: &mut Archiv, xml: &str) -> Vec<String> {
    let mut aus = Vec::new();
    let mut nenne = |n: usize, eins: &str, viele: &str| if n > 0 { aus.push(if n == 1 { eins.into() } else { viele.replace("{}", &n.to_string()) }) };
    let zahl = |was: &str| xml.matches(was).count();
    nenne(zahl("<dgm:relIds"), "Eine SmartArt-Grafik fehlt.", "{} SmartArt-Grafiken fehlen.");
    nenne(zahl("<c:chart "), "Ein Diagramm aus Word fehlt. Kopiere es dort als Bild.", "{} Diagramme aus Word fehlen. Kopiere sie dort als Bilder.");
    // Was ein Textfeld ist, kommt als Text mit.
    let formen = xml.split("<wps:wsp").skip(1).filter(|s| !s.split("</wps:wsp>").next().unwrap_or("").contains("<w:txbxContent")).count();
    nenne(formen, "Eine gezeichnete Form fehlt.", "{} gezeichnete Formen fehlen.");
    let beschnitten = xml.split("<a:srcRect").skip(1).filter(|s| s.split('>').next().unwrap_or("").contains("=\"")).count();
    nenne(beschnitten, "Ein in Word zugeschnittenes Bild ist wieder ganz zu sehen.", "{} in Word zugeschnittene Bilder sind wieder ganz zu sehen.");
    nenne(archiv.text("word/comments.xml").matches("<w:comment ").count(), "Ein Kommentar ist nicht dabei.", "{} Kommentare sind nicht dabei.");
    if zahl("<w:ins ") + zahl("<w:del ") > 0 {
        aus.push("Nachverfolgte Änderungen gelten als angenommen.".into());
    }
    if ["ADDIN ZOTERO", "ADDIN Citavi", "CitaviPlaceholder", "ADDIN CSL_CITATION", "ADDIN EN.CITE", " CITATION "].iter().any(|z| xml.contains(z)) {
        aus.push("Literaturangaben sind normaler Text, keine Verweise auf eine .bib-Datei.".into());
    }
    aus
}

/// Füllt `ziel` und nennt, was nicht übernommen wurde.
fn umwandeln(pandoc: &Path, quelle: &Path, ziel: &Path, abbruch: &Abbruch, melden: Melder) -> Ergebnis<Vec<String>> {
    let nicht = |e: std::io::Error| fehler("Schreiben fehlgeschlagen", e);
    melden("Word-Datei wird gelesen", None);
    // Eine Kopie: Word hält die Datei sonst womöglich gesperrt, und Umlaute im Pfad spielen keine Rolle.
    let (kopie, zerlegt) = (ziel.join(".quelle.docx"), ziel.join(".zerlegt.json"));
    fs::copy(quelle, &kopie).map_err(|e| fehler("Die Word-Datei ist nicht lesbar", e))?;
    let mut archiv = Archiv::oeffnen(&kopie)?;
    let lauf = ausfuehren(
        Command::new(pandoc).args(["--sandbox", "-f", "docx+styles", "-t", "json", "-o", ".zerlegt.json", ".quelle.docx"]).current_dir(ziel),
        Some(abbruch),
        Duration::from_secs(10 * 60),
        |_| {},
    )
    .map_err(|e| fehler("Pandoc ließ sich nicht starten", e))?;
    if abbruch.ist_ab() {
        return Err(ABGEBROCHEN.into());
    }
    if !lauf.ok {
        return Err(if lauf.zeit_um { "Die Word-Datei ist zu groß, nach zehn Minuten war sie noch nicht gelesen.".into() } else { fehler("Pandoc kann die Word-Datei nicht lesen", lauf.ausgabe.trim()) });
    }
    let daten: serde_json::Value = fs::read(&zerlegt).map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string())).map_err(|e| fehler("Die Word-Datei ließ sich nicht zerlegen", e))?;

    let (xml, stile, eigenschaften) = (archiv.text("word/document.xml"), archiv.text("word/styles.xml"), archiv.text("docProps/core.xml"));
    let mut hinweise = verluste(&mut archiv, &xml);
    let vorgaben = Vorgaben {
        sprache: sprache(&stile, &xml),
        textbreite: textbreite(&xml),
        nummern: nummeriert(&stile),
        titel: inhalt(&eigenschaften, "dc:title"),
        autor: inhalt(&eigenschaften, "dc:creator").filter(|a| !a.starts_with("Microsoft") && a != "python-docx"),
    };
    melden("Text und Bilder werden übernommen", None);

    let mut schon: HashMap<String, Option<String>> = HashMap::new();
    let mut namen = std::collections::HashSet::new();
    let mut verlinkt = 0;
    let mut holen = |w: &Bildwunsch| -> Option<String> {
        if let Some(p) = schon.get(w.quelle) {
            return p.clone();
        }
        let mut tun = || {
            if abbruch.ist_ab() {
                return None;
            }
            // Das Bild kann nur im Archiv liegen. Verknüpfte Dateien und Adressen ruft Texwell nicht ab.
            let innen = w.quelle.trim_start_matches('/');
            let Some(bytes) = archiv.lesen(&format!("word/{innen}")).or_else(|| archiv.lesen(innen)) else {
                verlinkt += 1;
                return None;
            };
            let endung = bilder::direkt(&bytes).unwrap_or("png");
            let name = (1..).map(|n| if n == 1 { w.name.clone() } else { format!("{}-{n}", w.name) }).find(|n| !namen.contains(n))?;
            let pfad = format!("bilder/{name}.{endung}");
            let datei = ziel.join(&pfad);
            fs::create_dir_all(ziel.join("bilder")).ok()?;
            if bilder::direkt(&bytes).is_some() {
                fs::write(&datei, &bytes).ok()?;
            } else {
                let roh = ziel.join(".bild");
                fs::write(&roh, &bytes).ok()?;
                let gut = bilder::als_png(&roh, &datei, w.zoll);
                let _ = fs::remove_file(&roh);
                if !gut {
                    return None;
                }
            }
            namen.insert(name);
            Some(pfad)
        };
        let e = tun();
        schon.insert(w.quelle.to_string(), e.clone());
        e
    };
    let fertig = latex::schreiben(&daten, &vorgaben, &mut holen);
    if abbruch.ist_ab() {
        return Err(ABGEBROCHEN.into());
    }
    let fehlen = schon.values().filter(|p| p.is_none()).count() - verlinkt;
    for (n, eins, viele) in [
        (fehlen, "Ein Bild ließ sich nicht umwandeln. Dort steht ein Platzhalter.", "{} Bilder ließen sich nicht umwandeln. Dort stehen Platzhalter."),
        (verlinkt, "Ein Bild ist in Word nur verknüpft. Dort steht ein Platzhalter.", "{} Bilder sind in Word nur verknüpft. Dort stehen Platzhalter."),
    ] {
        if n > 0 {
            hinweise.push(if n == 1 { eins.into() } else { viele.replace("{}", &n.to_string()) });
        }
    }
    if !fertig.fremd.is_empty() {
        let zeichen: Vec<String> = fertig.fremd.iter().take(12).map(|c| if c.is_control() || ('\u{e000}'..='\u{f8ff}').contains(c) { format!("U+{:04X}", *c as u32) } else { c.to_string() }).collect();
        hinweise.push(format!("Diese Zeichen kennt pdfLaTeX nicht, dort steht ein Fragezeichen: {}", zeichen.join(" ")));
    }

    for (pfad, text) in &fertig.dateien {
        let datei = ziel.join(pfad);
        fs::create_dir_all(datei.parent().unwrap_or(ziel)).map_err(nicht)?;
        let kopf = if pfad == "main.tex" && !hinweise.is_empty() { format!("% Aus Word übernommen. Bitte prüfen:\n{}\n", hinweise.iter().map(|h| format!("% - {h}\n")).collect::<String>()) } else { String::new() };
        fs::write(datei, kopf + text).map_err(nicht)?;
    }
    drop(archiv);
    fs::remove_file(&kopie).and_then(|_| fs::remove_file(&zerlegt)).map_err(nicht)?;
    Ok(hinweise)
}

/// Ist Pandoc schon da? Sonst fragt die Oberfläche vor dem Laden.
#[tauri::command(async)]
pub fn word_bereit(app: AppHandle) -> Ergebnis<bool> {
    Ok(eigenes(&ort(&app)?).or_else(vorhandenes).is_some())
}

/// Macht aus einer Word-Datei ein Projekt im Arbeitsordner. Fehlt Pandoc, lädt es der Aufruf vorher.
#[tauri::command(async)]
pub fn word_importieren(app: AppHandle, import: State<Import>, arbeitsordner: String, name: String, quelle: String) -> Ergebnis<Ergebnisbericht> {
    let Ok(_wache) = import.laufend.try_lock() else { return Err("Eine andere Word-Datei wird gerade noch übernommen.".into()) };
    let abbruch = Abbruch::default();
    *import.abbruch.lock().unwrap_or_else(|e| e.into_inner()) = abbruch.clone();
    let ziel = Path::new(&arbeitsordner).join(einfacher_name(&name)?);
    // Vor dem Laden: Ein vergebener Name oder eine falsche Datei soll nicht erst danach auffallen.
    if ziel.symlink_metadata().is_ok() {
        return Err("Diesen Namen gibt es schon.".into());
    }
    let quelle = Path::new(&quelle);
    Archiv::oeffnen(quelle)?;
    let melden = |schritt: &str, anteil: Option<f64>| {
        let _ = app.emit("word-stand", (schritt, anteil));
    };
    let pandoc = einrichten(&ort(&app)?, &abbruch, &melden).map_err(|e| if abbruch.ist_ab() { ABGEBROCHEN.into() } else { e })?;
    let mut hinweise = Vec::new();
    neuer_ordner(&ziel, |b| umwandeln(&pandoc, quelle, b, &abbruch, &melden).map(|h| hinweise = h))?;
    Ok(Ergebnisbericht { pfad: ziel.to_string_lossy().into_owned(), hinweise })
}

#[tauri::command(async)]
pub fn word_abbrechen(import: State<Import>) {
    import.abbruch.lock().unwrap_or_else(|e| e.into_inner()).abbrechen();
}
