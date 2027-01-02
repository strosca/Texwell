//! Mehrere Fenster von Texwell sind eigene Programme. Was sie sich teilen, sperren sie hier füreinander.
//! Windows löst jede Sperre von selbst, wenn das Programm endet, auch nach einem Absturz.

use crate::dateien::{Ergebnis, fehler, stand_von};
use std::{
    fs::{self, File, TryLockError},
    path::{Path, PathBuf},
    process::Command,
    sync::OnceLock,
};
use tauri::{AppHandle, Manager};

/// Damit startet ein weiteres Fenster. Ohne diese Angabe holt Windows das vorhandene nach vorn.
pub const NEU: &str = "--neues-fenster";

/// Gilt, solange es lebt.
#[derive(Debug)]
pub struct Riegel(#[allow(dead_code)] File);

fn datei(ort: &Path) -> std::io::Result<File> {
    fs::create_dir_all(ort.parent().unwrap_or(ort))?;
    File::options().create(true).truncate(false).write(true).open(ort)
}

/// `None`, wenn ein anderes Fenster die Sperre hält.
pub fn versuchen(ort: &Path) -> std::io::Result<Option<Riegel>> {
    let f = datei(ort)?;
    match f.try_lock() {
        Ok(()) => Ok(Some(Riegel(f))),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(e)) => Err(e),
    }
}

/// Wartet, bis die Sperre frei ist. Geht das nicht, läuft es ohne weiter: besser als gar nicht.
pub fn warten(ort: &Path) -> Option<Riegel> {
    let f = datei(ort).ok()?;
    f.lock().ok()?;
    Some(Riegel(f))
}

fn sperren(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_local_data_dir().map(|o| o.join("sperren")).map_err(|e| fehler("Kein Datenordner", e))
}

/// Ein Projekt ist immer nur in einem Fenster offen. Sonst schrieben zwei in dieselben Hilfsdateien.
pub fn projekt(app: &AppHandle, pfad: &Path) -> Ergebnis<Option<Riegel>> {
    let name = stand_von(pfad.to_string_lossy().to_lowercase().trim_end_matches(['\\', '/']).as_bytes());
    match versuchen(&sperren(app)?.join(format!("projekt-{name}"))) {
        Ok(Some(r)) => Ok(Some(r)),
        Ok(None) => Err("Dieses Projekt ist schon in einem anderen Texwell-Fenster offen.".into()),
        // Ohne Sperre lässt sich trotzdem arbeiten.
        Err(_) => Ok(None),
    }
}

/// Nummer dieses Fensters, ab 1. Für Ordner, die jedes Fenster für sich braucht.
pub fn nummer(app: &AppHandle) -> u32 {
    static MEINE: OnceLock<(u32, Option<Riegel>)> = OnceLock::new();
    MEINE
        .get_or_init(|| {
            let Ok(ordner) = sperren(app) else { return (1, None) };
            (1..100).find_map(|n| versuchen(&ordner.join(format!("fenster-{n}"))).ok().flatten().map(|r| (n, Some(r)))).unwrap_or((std::process::id(), None))
        })
        .0
}

#[tauri::command(async)]
pub fn neues_fenster() -> Ergebnis<()> {
    let nicht = |e| fehler("Das neue Fenster ließ sich nicht öffnen", e);
    Command::new(std::env::current_exe().map_err(nicht)?).arg(NEU).spawn().map(drop).map_err(nicht)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sperre_gilt_bis_zum_ende() {
        let t = tempfile::tempdir().unwrap();
        let ort = t.path().join("neu/a");
        let erste = versuchen(&ort).unwrap();
        assert!(erste.is_some());
        assert!(versuchen(&ort).unwrap().is_none(), "schon vergeben");
        assert!(versuchen(&t.path().join("neu/b")).unwrap().is_some());
        drop(erste);
        assert!(versuchen(&ort).unwrap().is_some());
        assert!(warten(&ort).is_some());
    }
}
