//! Was die Startseite über ein Projekt zeigt, ohne es zu öffnen.

use crate::{
    dateien::{Ergebnis, Projekttext, alle_dateien, baum, texte},
    einstellungen::{Sperre, ist_bekannt},
    kompilieren::Orte,
};
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, ipc::Response};

#[derive(Serialize, Debug)]
pub struct Ueberblick {
    /// Letzte Änderung an einer Datei, in Millisekunden.
    geaendert: Option<u64>,
    dateien: usize,
    groesse: u64,
    texte: Vec<Projekttext>,
}

fn millisekunden(t: SystemTime) -> Option<u64> {
    t.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

fn ansehen(ordner: &Path) -> Ergebnis<Ueberblick> {
    let mut u = Ueberblick { geaendert: None, dateien: 0, groesse: 0, texte: texte(ordner)? };
    alle_dateien(baum(ordner)?, &mut |e| {
        if e.kinder.is_none() && let Ok(m) = fs::metadata(ordner.join(&e.pfad)) {
            u.dateien += 1;
            u.groesse += m.len();
            u.geaendert = u.geaendert.max(m.modified().ok().and_then(millisekunden));
        }
    });
    Ok(u)
}

/// Nur Projekte aus der Liste „Zuletzt geöffnet“.
fn bekannt(app: &AppHandle, sperre: &State<Sperre>, pfad: &str) -> Ergebnis<PathBuf> {
    let ordner = PathBuf::from(pfad);
    if !ist_bekannt(app, sperre, pfad)? || !ordner.is_dir() {
        return Err("Diesen Ordner gibt es nicht mehr, oder er ist gerade nicht erreichbar.".into());
    }
    Ok(ordner)
}

#[tauri::command(async)]
pub fn ueberblick_lesen(app: AppHandle, sperre: State<Sperre>, pfad: String) -> Ergebnis<Ueberblick> {
    ansehen(&bekannt(&app, &sperre, &pfad)?)
}

/// Das letzte PDF, sonst eines, das neben der Hauptdatei liegt. Leer, wenn es keines gibt.
#[tauri::command(async)]
pub fn ueberblick_pdf(app: AppHandle, sperre: State<Sperre>, pfad: String, haupt: String) -> Ergebnis<Response> {
    let orte = Orte::neu(&bekannt(&app, &sperre, &pfad)?, &haupt)?;
    let daneben = orte.ordner.join(format!("{}.pdf", orte.stamm));
    Ok(Response::new(fs::read(orte.anzeige("pdf")).or_else(|_| fs::read(daneben)).unwrap_or_default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zaehlt_ohne_hilfsdateien() {
        let t = tempfile::tempdir().unwrap();
        fs::create_dir_all(t.path().join(".texwell/anzeige")).unwrap();
        for (p, text) in [("main.tex", "Größe"), ("bild.png", "1234"), (".texwell/anzeige/main.pdf", "xxxxxxxxxx")] {
            fs::write(t.path().join(p), text).unwrap();
        }
        let u = ansehen(t.path()).unwrap();
        assert_eq!((u.dateien, u.groesse, u.texte.len()), (2, 11, 1));
        assert!(u.geaendert.is_some());
    }
}
