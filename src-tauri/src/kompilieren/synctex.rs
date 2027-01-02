//! Zwischen Text und PDF springen, über das Programm `synctex` aus TeX Live.

use super::{Orte, texlive::Tex};
use crate::dateien::{Ergebnis, aufloesen, fehler};
use serde::Serialize;
use std::{collections::HashMap, io::Read, path::Path, process::Stdio};

/// Kasten im PDF, in Punkten ab der oberen linken Ecke der Seite.
#[derive(Serialize, Debug, PartialEq)]
pub struct Stelle {
    pub seite: u32,
    pub x: f64,
    pub y: f64,
    pub breite: f64,
    pub hoehe: f64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Zeile {
    pub pfad: String,
    pub zeile: u32,
}

/// synctex gibt Pfade in der Codepage von Windows aus, nicht in UTF-8.
fn entziffern(bytes: &[u8]) -> String {
    if let Ok(t) = std::str::from_utf8(bytes) {
        return t.to_owned();
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::Globalization::{CP_ACP, MultiByteToWideChar};
        let laenge = bytes.len() as i32;
        let n = MultiByteToWideChar(CP_ACP, 0, bytes.as_ptr(), laenge, std::ptr::null_mut(), 0);
        let mut weit = vec![0u16; n.max(0) as usize];
        MultiByteToWideChar(CP_ACP, 0, bytes.as_ptr(), laenge, weit.as_mut_ptr(), n);
        String::from_utf16_lossy(&weit)
    }
    #[cfg(not(windows))]
    String::from_utf8_lossy(bytes).into_owned()
}

/// Führt synctex aus und liefert die Angaben aller Treffer.
fn fragen(tex: &Tex, orte: &Orte, args: &[String]) -> Ergebnis<Vec<HashMap<String, String>>> {
    let mut befehl = tex.befehl("synctex.exe");
    befehl.args(args).current_dir(&orte.ordner);
    let roh = roh_ausfuehren(&mut befehl).map_err(|e| fehler("SyncTeX ließ sich nicht starten", e))?;
    let mut alle = vec![HashMap::<String, String>::new()];
    for zeile in entziffern(&roh).lines() {
        let Some((name, wert)) = zeile.split_once(':') else { continue };
        if name == "Output" && alle.last().is_some_and(|w| w.contains_key("Page")) {
            alle.push(HashMap::new());
        }
        alle.last_mut().unwrap().entry(name.to_owned()).or_insert_with(|| wert.trim().to_owned());
    }
    alle.retain(|w| w.contains_key("Page") || w.contains_key("Line"));
    Ok(alle)
}

fn roh_ausfuehren(befehl: &mut std::process::Command) -> std::io::Result<Vec<u8>> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        befehl.creation_flags(0x0800_0000);
    }
    let mut kind = befehl.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
    let mut aus = Vec::new();
    if let Some(mut s) = kind.stdout.take() {
        s.read_to_end(&mut aus)?;
    }
    kind.wait()?;
    Ok(aus)
}

/// `titel`: In der Zeile steht eine Überschrift. Beginnt sie eine neue Seite, gehört auch der Fuß der
/// vorigen zu dieser Zeile. Dann zählt die letzte Seite.
pub fn zum_pdf(tex: &Tex, projekt: &Path, haupt: &str, pfad: &str, zeile: u32, titel: bool) -> Ergebnis<Option<Stelle>> {
    let orte = Orte::neu(projekt, haupt)?;
    let datei = aufloesen(projekt, pfad)?;
    // Was TeX über den Projektordner gefunden hat, heißt im PDF `…/Arbeit/../Arbeit/kapitel.tex`.
    let umweg = orte.hinauf().map(|h| format!("{}/{h}/{pfad}", orte.ordner.display()));
    let mut antwort = Vec::new();
    for name in std::iter::once(datei.to_string_lossy().into_owned()).chain(umweg) {
        let stelle = format!("{zeile}:1:{}", name.replace('\\', "/"));
        let args = ["view".into(), "-i".into(), stelle, "-o".into(), format!(".texwell/anzeige/{}.pdf", orte.stamm)];
        antwort = fragen(tex, &orte, &args)?;
        if !antwort.is_empty() {
            break;
        }
    }
    let seite = |w: &HashMap<String, String>| w.get("Page").and_then(|s| s.parse::<u32>().ok());
    let letzte = antwort.iter().filter_map(seite).max();
    let Some(w) = antwort.iter().find(|w| !titel || seite(w) == letzte) else { return Ok(None) };
    let zahl = |n: &str| w.get(n).and_then(|t| t.parse::<f64>().ok());
    Ok((|| {
        let (h, v, breite, hoehe) = (zahl("h")?, zahl("v")?, zahl("W")?, zahl("H")?);
        Some(Stelle { seite: zahl("Page")? as u32, x: h, y: v - hoehe, breite, hoehe })
    })())
}

pub fn zum_text(tex: &Tex, projekt: &Path, haupt: &str, seite: u32, x: f64, y: f64) -> Ergebnis<Option<Zeile>> {
    let orte = Orte::neu(projekt, haupt)?;
    let args = ["edit".into(), "-o".into(), format!("{seite}:{x}:{y}:.texwell/anzeige/{}.pdf", orte.stamm)];
    let Some(w) = fragen(tex, &orte, &args)?.into_iter().next() else { return Ok(None) };
    Ok((|| {
        let zeile = w.get("Line")?.parse().ok()?;
        // Auflösen gleicht `/./`, kurze Windows-Namen und Groß-/Kleinschreibung an.
        let datei = orte.ordner.join(w.get("Input")?).canonicalize().ok()?;
        let relativ = datei.strip_prefix(projekt.canonicalize().ok()?).ok()?.to_string_lossy().replace('\\', "/");
        // Verzeichnisse wie das Literaturverzeichnis stehen in Hilfsdateien, die niemand bearbeitet.
        (!relativ.split('/').any(crate::dateien::ist_verborgen)).then_some(Zeile { pfad: relativ, zeile })
    })())
}
