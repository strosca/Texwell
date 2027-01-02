//! Befehle für die Oberfläche. Jeder Befehl nennt sein Projekt, damit ein verspätetes
//! Speichern nach einem Projektwechsel nie im falschen Ordner landet.

use super::{Entwurfsordner, Ergebnis, *};
use crate::instanz::{self, Riegel};
use notify::{RecursiveMode, Watcher};
use std::{
    sync::{Mutex, mpsc},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};

type Geoeffnet = (PathBuf, Option<notify::RecommendedWatcher>, Option<Riegel>);

#[derive(Default)]
pub struct Offen(Mutex<Option<Geoeffnet>>);

impl Offen {
    pub fn projekt(&self, projekt: &str) -> Ergebnis<PathBuf> {
        match self.0.lock().unwrap().as_ref() {
            Some((p, ..)) if p == Path::new(projekt) => Ok(p.clone()),
            _ => Err("Dieses Projekt ist nicht mehr geöffnet.".into()),
        }
    }
}

/// Meldet Änderungen im Projektordner gebündelt an die Oberfläche.
fn beobachten(app: AppHandle, projekt: &Path) -> notify::Result<notify::RecommendedWatcher> {
    let (sender, empfaenger) = mpsc::channel::<()>();
    let wurzel = projekt.to_path_buf();
    let mut waechter = notify::recommended_watcher(move |ereignis: notify::Result<notify::Event>| {
        let relevant = match &ereignis {
            Ok(e) if e.kind.is_access() => false,
            Ok(e) => {
                e.paths.is_empty()
                    || e.paths.iter().any(|p| {
                        p.strip_prefix(&wurzel).is_ok_and(|r| !r.iter().any(|t| ist_verborgen(&t.to_string_lossy())))
                    })
            }
            Err(_) => true,
        };
        if relevant {
            let _ = sender.send(());
        }
    })?;
    waechter.watch(projekt, RecursiveMode::Recursive)?;
    let name = projekt.to_string_lossy().into_owned();
    std::thread::spawn(move || {
        while empfaenger.recv().is_ok() {
            while empfaenger.recv_timeout(Duration::from_millis(150)).is_ok() {}
            let _ = app.emit("projekt-geaendert", &name);
        }
    });
    Ok(waechter)
}

#[derive(Serialize)]
pub struct Projekt {
    pfad: String,
    name: String,
    /// `false`, wenn Windows den Ordner nicht beobachten kann, etwa auf Netzlaufwerken.
    beobachtet: bool,
}

#[tauri::command(async)]
pub fn projekt_oeffnen(app: AppHandle, offen: State<Offen>, pfad: String) -> Ergebnis<Projekt> {
    let ordner = PathBuf::from(&pfad);
    if !ordner.is_dir() {
        return Err(format!("Den Ordner gibt es nicht mehr: {pfad}"));
    }
    let riegel = instanz::projekt(&app, &ordner)?;
    let waechter = beobachten(app, &ordner).ok();
    let beobachtet = waechter.is_some();
    let name = ordner.file_name().map_or(pfad.clone(), |n| n.to_string_lossy().into_owned());
    *offen.0.lock().unwrap() = Some((ordner, waechter, riegel));
    Ok(Projekt { pfad, name, beobachtet })
}

#[tauri::command(async)]
pub fn projekt_schliessen(offen: State<Offen>) {
    *offen.0.lock().unwrap() = None;
}

#[tauri::command(async)]
pub fn baum_lesen(offen: State<Offen>, projekt: String) -> Ergebnis<Vec<Eintrag>> {
    baum(&offen.projekt(&projekt)?)
}

/// Alle LaTeX-Texte des Projekts, für Suche, Vervollständigung und Hauptdatei.
#[tauri::command(async)]
pub fn texte_lesen(offen: State<Offen>, projekt: String) -> Ergebnis<Vec<Projekttext>> {
    texte(&offen.projekt(&projekt)?)
}

#[tauri::command(async)]
pub fn fingerabdruck_lesen(offen: State<Offen>, projekt: String) -> Ergebnis<String> {
    fingerabdruck(&offen.projekt(&projekt)?)
}

#[tauri::command(async)]
pub fn datei_lesen(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<Text> {
    lesen(&aufloesen(&offen.projekt(&projekt)?, &pfad)?)
}

/// Bilder und PDFs für die Vorschau, unverändert.
#[tauri::command(async)]
pub fn datei_roh(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<tauri::ipc::Response> {
    roh(&aufloesen(&offen.projekt(&projekt)?, &pfad)?).map(tauri::ipc::Response::new)
}

#[tauri::command(async)]
pub fn datei_stand(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<Option<String>> {
    Ok(stand(&aufloesen(&offen.projekt(&projekt)?, &pfad)?))
}

#[tauri::command(async)]
pub fn datei_schreiben(
    offen: State<Offen>,
    projekt: String,
    pfad: String,
    text: String,
    format: Format,
    erwartet: Option<String>,
) -> Ergebnis<Gespeichert> {
    speichern(&ausgabe_ort(&offen.projekt(&projekt)?, &pfad)?, &text, format, erwartet.as_deref())
}

#[tauri::command(async)]
pub fn datei_anlegen(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<()> {
    name_pruefen(&pfad)?;
    anlegen(&aufloesen(&offen.projekt(&projekt)?, &pfad)?)
}

#[tauri::command(async)]
pub fn datei_duplizieren(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<String> {
    duplizieren(&aufloesen(&offen.projekt(&projekt)?, &pfad)?)
}

#[tauri::command(async)]
pub fn ordner_anlegen(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<()> {
    name_pruefen(&pfad)?;
    let ziel = aufloesen(&offen.projekt(&projekt)?, &pfad)?;
    if ziel.exists() {
        return Err("Diesen Namen gibt es schon.".into());
    }
    fs::create_dir_all(ziel).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))
}

#[tauri::command(async)]
pub fn umbenennen(offen: State<Offen>, projekt: String, von: String, nach: String) -> Ergebnis<()> {
    let neu = nach.rsplit('/').next().unwrap_or(&nach);
    name_pruefen(neu)?;
    let wurzel = offen.projekt(&projekt)?;
    verschieben(&aufloesen(&wurzel, &von)?, &aufloesen(&wurzel, &nach)?)
}

#[tauri::command(async)]
pub fn in_papierkorb(offen: State<Offen>, projekt: String, pfad: String) -> Ergebnis<()> {
    let ziel = aufloesen(&offen.projekt(&projekt)?, &pfad)?;
    trash::delete(ziel).map_err(|e| fehler("Löschen fehlgeschlagen", e))
}

fn entwuerfe(app: &AppHandle) -> Ergebnis<Entwurfsordner> {
    app.path().app_local_data_dir().map(|o| Entwurfsordner(o.join("entwuerfe"))).map_err(|e| fehler("Kein Datenordner", e))
}

#[tauri::command(async)]
pub fn entwurf_sichern(app: AppHandle, projekt: String, pfad: String, text: String) -> Ergebnis<()> {
    entwuerfe(&app)?.sichern(&projekt, &pfad, &text)
}

#[tauri::command(async)]
pub fn entwurf_lesen(app: AppHandle, projekt: String, pfad: String) -> Ergebnis<Option<String>> {
    Ok(entwuerfe(&app)?.lesen(&projekt, &pfad))
}

#[tauri::command(async)]
pub fn entwurf_loeschen(app: AppHandle, projekt: String, pfad: String) -> Ergebnis<()> {
    entwuerfe(&app)?.loeschen(&projekt, &pfad);
    Ok(())
}
