//! Dateien eines Projekts: lesen, atomar schreiben, verwalten.
//! Hier steht nur Logik ohne Tauri, damit sie sich direkt testen lässt.

pub mod befehle;
mod schreiben;
#[cfg(test)]
mod tests;

pub use schreiben::atomar;

use serde::{Deserialize, Serialize};
use std::{
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Component, Path, PathBuf},
};

pub type Ergebnis<T> = Result<T, String>;

const VERBORGEN: [&str; 4] = [".git", ".texwell", "node_modules", "desktop.ini"];
const MAX_TEXT: u64 = 10 * 1024 * 1024;
const MAX_ROH: u64 = 200 * 1024 * 1024;

#[derive(Serialize)]
pub struct Eintrag {
    pub name: String,
    /// Pfad ab dem Projektordner, immer mit `/`.
    pub pfad: String,
    /// Nur bei Ordnern gesetzt.
    pub kinder: Option<Vec<Eintrag>>,
}

#[derive(Serialize, Debug)]
pub struct Text {
    pub text: String,
    pub stand: String,
    pub format: Format,
}

/// Eigenheiten der Datei, die beim Speichern erhalten bleiben.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct Format {
    pub crlf: bool,
    pub bom: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "art", rename_all = "lowercase")]
pub enum Gespeichert {
    Ok { stand: String },
    /// Die Datei sieht anders aus als beim letzten Lesen. Es wurde nichts geschrieben.
    Konflikt { geloescht: bool },
}

pub fn fehler(tun: &str, e: impl std::fmt::Display) -> String {
    format!("{tun}: {e}")
}

/// Löst einen Projektpfad auf und verhindert, dass er den Projektordner verlässt.
pub fn aufloesen(projekt: &Path, pfad: &str) -> Ergebnis<PathBuf> {
    let relativ = Path::new(pfad);
    let gueltig = !pfad.is_empty() && relativ.components().all(|t| matches!(t, Component::Normal(_)));
    if !gueltig {
        return Err(format!("Ungültiger Pfad: {pfad}"));
    }
    Ok(projekt.join(relativ))
}

/// Wohin exportiert wird: im Projekt oder an einen Ort, den der Nutzer im Dialog gewählt hat.
/// Dort nur Zeichnungen und PDFs, damit nie ein Programm entstehen kann.
pub fn ausgabe_ort(projekt: &Path, pfad: &str) -> Ergebnis<PathBuf> {
    let ziel = Path::new(pfad);
    if !ziel.is_absolute() {
        return aufloesen(projekt, pfad);
    }
    let erlaubt = ziel.extension().is_some_and(|e| ["pdf", "svg"].contains(&e.to_string_lossy().to_lowercase().as_str()));
    if erlaubt { Ok(ziel.to_path_buf()) } else { Err("Exportieren geht nur als PDF oder SVG.".into()) }
}

/// Prüft neue Namen nach den Regeln von Windows, auch wenn die Tests woanders laufen.
pub fn name_pruefen(pfad: &str) -> Ergebnis<()> {
    for name in pfad.split('/') {
        let stamm = name.split('.').next().unwrap_or("").trim_end().to_uppercase();
        let reserviert = matches!(stamm.as_str(), "CON" | "PRN" | "AUX" | "NUL")
            || (stamm.len() == 4
                && (stamm.starts_with("COM") || stamm.starts_with("LPT"))
                && stamm.ends_with(|c: char| c.is_ascii_digit() && c != '0'));
        if name.trim().is_empty() {
            return Err("Der Name darf nicht leer sein.".into());
        }
        if name.contains(|c: char| c.is_control() || r#"<>:"\|?*"#.contains(c)) {
            return Err(format!("„{name}“ enthält ein Zeichen, das Windows nicht erlaubt."));
        }
        if name.ends_with(['.', ' ']) {
            return Err(format!("„{name}“ darf nicht mit Punkt oder Leerzeichen enden."));
        }
        if reserviert {
            return Err(format!("„{name}“ ist unter Windows reserviert."));
        }
    }
    Ok(())
}

pub fn ist_verborgen(name: &str) -> bool {
    VERBORGEN.contains(&name) || schreiben::ist_zwischendatei(name)
}

pub fn baum(ordner: &Path) -> Ergebnis<Vec<Eintrag>> {
    fn lesen(ordner: &Path, vor: &str) -> std::io::Result<Vec<Eintrag>> {
        let mut liste = Vec::new();
        for eintrag in fs::read_dir(ordner)?.flatten() {
            let name = eintrag.file_name().to_string_lossy().into_owned();
            if ist_verborgen(&name) {
                continue;
            }
            let Ok(typ) = eintrag.file_type() else { continue };
            let pfad = if vor.is_empty() { name.clone() } else { format!("{vor}/{name}") };
            // Verknüpfte Ordner nicht betreten: Sie könnten im Kreis führen.
            let kinder = typ.is_dir().then(|| lesen(&eintrag.path(), &pfad).unwrap_or_default());
            liste.push(Eintrag { name, pfad, kinder });
        }
        liste.sort_by_cached_key(|e| (e.kinder.is_none(), e.name.to_lowercase()));
        Ok(liste)
    }
    lesen(ordner, "").map_err(|e| fehler("Der Projektordner ist nicht lesbar", e))
}

pub fn alle_dateien(liste: Vec<Eintrag>, tun: &mut impl FnMut(&Eintrag)) {
    for e in liste {
        tun(&e);
        alle_dateien(e.kinder.unwrap_or_default(), tun);
    }
}

const HILFSDATEIEN: [&str; 21] = [
    ".aux", ".log", ".toc", ".lof", ".lot", ".out", ".blg", ".bcf", ".run.xml", ".fls", ".fdb_latexmk", ".synctex.gz", ".synctex", ".nav", ".snm", ".vrb", ".idx", ".ilg", ".ind",
    ".xdv", ".synctex(busy)",
];

/// Pfade aller Dateien, ohne das, was LaTeX selbst erzeugt.
pub fn ohne_hilfsdateien(projekt: &Path) -> Ergebnis<Vec<String>> {
    let mut pfade = Vec::new();
    alle_dateien(baum(projekt)?, &mut |e| {
        if e.kinder.is_none() {
            pfade.push(e.pfad.clone());
        }
    });
    let alle: std::collections::HashSet<String> = pfade.iter().map(|p| p.to_lowercase()).collect();
    // Nur wenn die .tex daneben liegt. „messung.log“ kann auch eine Messung sein.
    pfade.retain(|pfad| {
        let klein = pfad.to_lowercase();
        !HILFSDATEIEN.iter().any(|e| klein.strip_suffix(e).is_some_and(|stamm| alle.contains(&format!("{stamm}.tex"))))
    });
    Ok(pfade)
}

#[derive(Serialize, Debug)]
pub struct Projekttext {
    pub pfad: String,
    pub text: String,
}

pub fn texte(projekt: &Path) -> Ergebnis<Vec<Projekttext>> {
    const ENDUNGEN: [&str; 7] = ["tex", "ltx", "bib", "sty", "cls", "tikz", "bbx"];
    let mut liste = Vec::new();
    alle_dateien(baum(projekt)?, &mut |e| {
        let passt = Path::new(&e.name).extension().is_some_and(|x| ENDUNGEN.contains(&x.to_string_lossy().to_lowercase().as_str()));
        if e.kinder.is_none() && passt && let Ok(t) = lesen(&projekt.join(&e.pfad)) {
            liste.push(Projekttext { pfad: e.pfad.clone(), text: t.text });
        }
    });
    Ok(liste)
}

/// Ändert sich, sobald sich im Projekt irgendeine sichtbare Datei ändert.
pub fn fingerabdruck(projekt: &Path) -> Ergebnis<String> {
    let mut h = DefaultHasher::new();
    // Das PDF, das ein Commit neben die Hauptdatei legt, ist ein Ergebnis und kein Grund für einen neuen Lauf.
    let ergebnis = |p: &str| {
        let ort = projekt.join(p);
        p.ends_with(".pdf") && ort.with_extension("tex").is_file() && ort.parent().zip(ort.file_name()).is_some_and(|(o, n)| o.join(".texwell/anzeige").join(n).is_file())
    };
    alle_dateien(baum(projekt)?, &mut |e| {
        if e.kinder.is_none() && !ergebnis(&e.pfad) && let Ok(m) = fs::metadata(projekt.join(&e.pfad)) {
            (&e.pfad, m.len(), m.modified().ok()).hash(&mut h);
        }
    });
    Ok(format!("{:x}", h.finish()))
}

pub fn stand_von(bytes: &[u8]) -> String {
    let mut h = DefaultHasher::new();
    bytes.hash(&mut h);
    format!("{:x}-{:x}", bytes.len(), h.finish())
}

pub fn lesen(datei: &Path) -> Ergebnis<Text> {
    let groesse = fs::metadata(datei).map_err(|e| fehler("Die Datei ist nicht lesbar", e))?.len();
    if groesse > MAX_TEXT {
        return Err("Die Datei ist zu groß für den Editor.".into());
    }
    let bytes = fs::read(datei).map_err(|e| fehler("Die Datei ist nicht lesbar", e))?;
    let stand = stand_von(&bytes);
    let bom = bytes.starts_with(b"\xEF\xBB\xBF");
    let inhalt = if bom { &bytes[3..] } else { &bytes[..] };
    if inhalt.contains(&0) {
        return Err("Das ist keine Textdatei.".into());
    }
    let text = std::str::from_utf8(inhalt)
        .map_err(|_| "Die Datei ist nicht in UTF-8 gespeichert. Texwell öffnet sie nicht, damit keine Umlaute kaputtgehen.")?;
    let alle = text.matches('\n').count();
    let format = Format { crlf: alle > 0 && text.matches("\r\n").count() * 2 > alle, bom };
    Ok(Text { text: text.replace("\r\n", "\n").replace('\r', "\n"), stand, format })
}

pub fn roh(datei: &Path) -> Ergebnis<Vec<u8>> {
    let nicht = |e| fehler("Die Datei ist nicht lesbar", e);
    if fs::metadata(datei).map_err(nicht)?.len() > MAX_ROH {
        return Err("Die Datei ist zu groß für die Vorschau.".into());
    }
    fs::read(datei).map_err(nicht)
}

pub fn stand(datei: &Path) -> Option<String> {
    fs::read(datei).ok().map(|b| stand_von(&b))
}

/// Schreibt nur, wenn die Datei noch dem erwarteten Stand entspricht.
/// `erwartet = None` heißt: Der Nutzer hat das Überschreiben bestätigt.
pub fn speichern(datei: &Path, text: &str, format: Format, erwartet: Option<&str>) -> Ergebnis<Gespeichert> {
    let text = if format.crlf { text.replace('\n', "\r\n") } else { text.to_owned() };
    let mut bytes = if format.bom { b"\xEF\xBB\xBF".to_vec() } else { Vec::new() };
    bytes.extend_from_slice(text.as_bytes());
    bytes_speichern(datei, &bytes, erwartet)
}

/// Wie `speichern`, für Dateien, die kein Text sind.
pub fn bytes_speichern(datei: &Path, bytes: &[u8], erwartet: Option<&str>) -> Ergebnis<Gespeichert> {
    let neu = stand_von(bytes);

    if let Some(erwartet) = erwartet {
        match fs::read(datei) {
            Ok(alt) => {
                let alt = stand_von(&alt);
                if alt == neu {
                    return Ok(Gespeichert::Ok { stand: neu });
                }
                if alt != erwartet {
                    return Ok(Gespeichert::Konflikt { geloescht: false });
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Gespeichert::Konflikt { geloescht: true });
            }
            Err(e) => return Err(fehler("Die Datei ist nicht lesbar", e)),
        }
    }
    atomar(datei, bytes).map_err(|e| fehler("Speichern fehlgeschlagen", e))?;
    Ok(Gespeichert::Ok { stand: neu })
}

pub fn anlegen(datei: &Path) -> Ergebnis<()> {
    if let Some(ordner) = datei.parent() {
        fs::create_dir_all(ordner).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))?;
    }
    fs::File::create_new(datei).map(drop).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => "Diesen Namen gibt es schon.".into(),
        _ => fehler("Die Datei ließ sich nicht anlegen", e),
    })
}

/// Legt eine Kopie daneben und nennt ihren Namen. Ohne Leerzeichen, damit LaTeX sie einbinden kann.
pub fn duplizieren(datei: &Path) -> Ergebnis<String> {
    let teil = |t: Option<&std::ffi::OsStr>| t.map(|t| t.to_string_lossy().into_owned()).unwrap_or_default();
    let (stamm, endung) = (teil(datei.file_stem()), datei.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    let bytes = fs::read(datei).map_err(|e| fehler("Die Datei ist nicht lesbar", e))?;
    for nr in 1..1000 {
        let name = format!("{stamm}-kopie{}{endung}", if nr > 1 { nr.to_string() } else { String::new() });
        let ziel = datei.with_file_name(&name);
        match fs::File::create_new(&ziel) {
            Ok(_) => return atomar(&ziel, &bytes).map(|_| name).map_err(|e| fehler("Die Kopie ließ sich nicht schreiben", e)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(fehler("Die Kopie ließ sich nicht anlegen", e)),
        }
    }
    Err("Es gibt schon zu viele Kopien.".into())
}

pub fn verschieben(von: &Path, nach: &Path) -> Ergebnis<()> {
    // Unter Windows zeigen „a.tex“ und „A.tex“ auf dieselbe Datei. Das ist kein Konflikt.
    let selbe = matches!((von.canonicalize(), nach.canonicalize()), (Ok(a), Ok(b)) if a == b);
    if nach.symlink_metadata().is_ok() && !selbe {
        return Err("Diesen Namen gibt es schon.".into());
    }
    if nach.starts_with(von) && nach != von {
        return Err("Ein Ordner kann nicht in sich selbst verschoben werden.".into());
    }
    schreiben::mit_geduld(|| fs::rename(von, nach)).map_err(|e| fehler("Verschieben fehlgeschlagen", e))
}

/// Noch nicht gespeicherter Text, außerhalb des Projekts. Hilft nach einem Absturz.
pub struct Entwurfsordner(pub PathBuf);

#[derive(Serialize, Deserialize)]
struct Entwurf {
    projekt: String,
    pfad: String,
    text: String,
}

impl Entwurfsordner {
    fn datei(&self, projekt: &str, pfad: &str) -> PathBuf {
        self.0.join(format!("{}.json", stand_von(format!("{projekt}\n{pfad}").as_bytes())))
    }

    pub fn sichern(&self, projekt: &str, pfad: &str, text: &str) -> Ergebnis<()> {
        let entwurf = Entwurf { projekt: projekt.into(), pfad: pfad.into(), text: text.into() };
        fs::create_dir_all(&self.0)
            .and_then(|_| atomar(&self.datei(projekt, pfad), &serde_json::to_vec(&entwurf)?))
            .map_err(|e| fehler("Der Entwurf ließ sich nicht sichern", e))
    }

    pub fn lesen(&self, projekt: &str, pfad: &str) -> Option<String> {
        let entwurf: Entwurf = serde_json::from_slice(&fs::read(self.datei(projekt, pfad)).ok()?).ok()?;
        (entwurf.projekt == projekt && entwurf.pfad == pfad).then_some(entwurf.text)
    }

    pub fn loeschen(&self, projekt: &str, pfad: &str) {
        let _ = fs::remove_file(self.datei(projekt, pfad));
    }
}
