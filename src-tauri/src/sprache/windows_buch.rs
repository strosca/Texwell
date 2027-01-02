//! Das Wörterbuch von Windows als zweite Meinung. Es kennt viel mehr zusammengesetzte Wörter als LTeX+.
//! Läuft auf dem PC, kein Wort verlässt ihn.

use crate::dateien::{Ergebnis, fehler};
use windows::{
    Win32::{
        Foundation::S_OK,
        Globalization::{ISpellCheckerFactory, SpellCheckerFactory},
        System::Com::{CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize},
    },
    core::{HSTRING, Result},
};

/// Gibt Windows frei, auch wenn unterwegs etwas schiefgeht.
struct Com(bool);
impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() }
        }
    }
}

fn unbekannt(sprache: &str, woerter: Vec<String>) -> Result<Option<Vec<String>>> {
    let _com = Com(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok());
    let fabrik: ISpellCheckerFactory = unsafe { CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER) }?;
    let sprache = HSTRING::from(sprache);
    if !unsafe { fabrik.IsSupported(&sprache) }?.as_bool() {
        return Ok(None);
    }
    let pruefer = unsafe { fabrik.CreateSpellChecker(&sprache) }?;
    let mut schlecht = Vec::new();
    for wort in woerter {
        let mut fund = None;
        if unsafe { pruefer.Check(&HSTRING::from(&wort))?.Next(&mut fund) } == S_OK {
            schlecht.push(wort);
        }
    }
    Ok(Some(schlecht))
}

/// Welche Wörter Windows nicht kennt. Nichts, wenn Windows die Sprache nicht prüfen kann.
#[tauri::command(async)]
pub fn sprache_unbekannt(sprache: String, woerter: Vec<String>) -> Ergebnis<Option<Vec<String>>> {
    unbekannt(&sprache, woerter).map_err(|e| fehler("Das Wörterbuch von Windows antwortet nicht", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_kennt_zusammengesetztes() {
        let woerter = ["Kreuzkorrelation", "Hüllkurvendetektion", "Messwertt", "Fehrler"].map(String::from).to_vec();
        // Auf einem englischen Windows fehlt das deutsche Wörterbuch.
        if let Some(schlecht) = unbekannt("de-DE", woerter).unwrap() {
            assert_eq!(schlecht, ["Messwertt", "Fehrler"]);
        }
        assert!(unbekannt("xx-XX", vec!["Wort".into()]).unwrap().is_none());
    }
}
