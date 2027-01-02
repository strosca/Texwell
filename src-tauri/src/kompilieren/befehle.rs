//! Befehle für die Oberfläche.

use super::{Art, Auftrag, Melder, Orte, Resultat, Werkstatt, synctex, texlive, uebersetzen, vorarbeiten};
use crate::dateien::{Ergebnis, atomar, befehle::Offen, fehler};
use std::{fs, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State, ipc::Response};

/// Verhindert, dass zwei Einrichtungen in denselben Ordner schreiben.
#[derive(Default)]
pub struct Einrichtung(Mutex<()>);

const STAND: &str = "kompilieren-stand";
const KEIN_TEX: &str = "LaTeX ist noch nicht eingerichtet.";

#[tauri::command(async)]
pub fn tex_ort() -> Option<String> {
    texlive::finden().map(|t| t.wurzel.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn tex_einrichten(app: AppHandle, einrichtung: State<Einrichtung>) -> Ergebnis<()> {
    let Ok(_wache) = einrichtung.0.try_lock() else { return Err("LaTeX wird gerade schon eingerichtet.".into()) };
    texlive::einrichten(&texlive::eigener_ort(), &|text| {
        let _ = app.emit(STAND, text);
    })
}

#[tauri::command(async)]
pub fn kompilieren(app: AppHandle, offen: State<Offen>, werkstatt: State<Werkstatt>, projekt: String, auftrag: Auftrag) -> Ergebnis<Resultat> {
    let ordner = offen.projekt(&projekt)?;
    let tex = texlive::finden().ok_or(KEIN_TEX)?;
    let abbruch = werkstatt.anmelden();
    let r = uebersetzen(&tex, &ordner, &auftrag, &werkstatt, &abbruch, &Melder {
        schritt: &|text| {
            let _ = app.emit(STAND, text);
        },
        anteil: &|anteil| {
            let _ = app.emit("kompilieren-anteil", anteil);
        },
        zwischenstand: &|| {
            let _ = app.emit("pdf-zwischenstand", &projekt);
        },
    })?;
    if r.art == Art::Gut {
        let app = app.clone();
        // Nur Beiwerk: Klappt es nicht, dauert der nächste Lauf so lange wie bisher.
        std::thread::spawn(move || vorarbeiten(&tex, &ordner, &auftrag, &app.state::<Werkstatt>()));
    }
    debug_assert!(r.art != Art::Abgebrochen || r.log.is_empty());
    Ok(r)
}

#[tauri::command(async)]
pub fn kompilieren_abbrechen(werkstatt: State<Werkstatt>) {
    werkstatt.abbrechen();
}

/// Das angezeigte PDF. Leer, wenn es noch keines gibt.
#[tauri::command(async)]
pub fn pdf_lesen(offen: State<Offen>, projekt: String, haupt: String) -> Ergebnis<Response> {
    let datei = Orte::neu(&offen.projekt(&projekt)?, &haupt)?.anzeige("pdf");
    match fs::read(datei) {
        Ok(b) => Ok(Response::new(b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Response::new(Vec::new())),
        Err(e) => Err(fehler("Das PDF ist nicht lesbar", e)),
    }
}

/// Speichert das fertige PDF dort, wo der Nutzer es haben will.
#[tauri::command(async)]
pub fn pdf_exportieren(offen: State<Offen>, projekt: String, haupt: String, ziel: String) -> Ergebnis<()> {
    let bytes = fs::read(Orte::neu(&offen.projekt(&projekt)?, &haupt)?.anzeige("pdf")).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?;
    atomar(std::path::Path::new(&ziel), &bytes).map_err(|e| fehler("Das PDF ließ sich nicht speichern. Ist es in einem anderen Programm offen?", e))
}

/// Zeigt auf Wunsch das PDF eines Laufs mit Fehlern.
#[tauri::command(async)]
pub fn pdf_uebernehmen(offen: State<Offen>, projekt: String, haupt: String) -> Ergebnis<()> {
    Orte::neu(&offen.projekt(&projekt)?, &haupt)?.uebernehmen()
}

#[tauri::command(async)]
pub fn zum_pdf(offen: State<Offen>, projekt: String, haupt: String, pfad: String, zeile: u32, titel: bool) -> Ergebnis<Option<synctex::Stelle>> {
    let ordner = offen.projekt(&projekt)?;
    synctex::zum_pdf(&texlive::finden().ok_or(KEIN_TEX)?, &ordner, &haupt, &pfad, zeile, titel)
}

#[tauri::command(async)]
pub fn zum_text(offen: State<Offen>, projekt: String, haupt: String, seite: u32, x: f64, y: f64) -> Ergebnis<Option<synctex::Zeile>> {
    let ordner = offen.projekt(&projekt)?;
    synctex::zum_text(&texlive::finden().ok_or(KEIN_TEX)?, &ordner, &haupt, seite, x, y)
}
