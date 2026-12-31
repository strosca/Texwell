//! Claude entwirft ein Layout. Es bekommt nur die Beschreibung und die Liste der Felder und antwortet mit
//! Werten dafür. Es hat dabei keine Werkzeuge und läuft in einem leeren Ordner, sieht also kein Projekt.

use crate::{
    claude::{abo_erzwingen, programm},
    dateien::{Ergebnis, fehler},
    kompilieren::prozess::{job::Job, ohne_fenster},
};
use std::{
    fs,
    io::{Read, Write},
    process::{Command, Stdio},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct Entwerfer(Mutex<Option<Job>>);

/// Nennt die Antwort von Claude, wie sie ist. Leer, wenn der Nutzer abgebrochen hat.
#[tauri::command(async)]
pub fn layout_entwerfen(app: AppHandle, entwerfer: State<Entwerfer>, anleitung: String, wunsch: String) -> Ergebnis<String> {
    let ordner = app.path().app_local_data_dir().map_err(|e| fehler("Kein Datenordner", e))?.join("layoutentwurf");
    fs::create_dir_all(&ordner).map_err(|e| fehler("Der Ordner für den Entwurf ließ sich nicht anlegen", e))?;
    let mut befehl = Command::new(programm());
    // Ohne Werkzeuge, eigene Anweisungen, Erweiterungen und Verlauf: nur Text hinein und Text heraus.
    befehl.args(["-p", "--tools", "", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--output-format", "json", "--system-prompt"]).arg(anleitung);
    befehl.current_dir(ordner).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    abo_erzwingen(|name| {
        befehl.env_remove(name);
    });
    ohne_fenster(&mut befehl);
    let nicht = |e: &dyn std::fmt::Display| fehler("Claude Code ließ sich nicht starten", e);
    let mut kind = {
        let mut platz = entwerfer.0.lock().unwrap();
        let mut kind = befehl.spawn().map_err(|e| nicht(&e))?;
        let job = Job::neu(&kind, true).inspect_err(|_| _ = kind.kill()).map_err(|e| nicht(&e))?;
        if let Some(alt) = platz.replace(job) {
            alt.beenden();
        }
        kind
    };
    if let Some(mut ein) = kind.stdin.take() {
        // Endet Claude sofort, steht der Grund in der Ausgabe.
        let _ = ein.write_all(wunsch.as_bytes());
    }
    let mut fehlerkanal = kind.stderr.take();
    let meldungen = std::thread::spawn(move || {
        let mut text = Vec::new();
        let _ = fehlerkanal.as_mut().map(|f| f.read_to_end(&mut text));
        String::from_utf8_lossy(&text).trim().to_owned()
    });
    let mut aus = Vec::new();
    if let Some(mut a) = kind.stdout.take() {
        a.read_to_end(&mut aus).map_err(|e| fehler("Claude antwortet nicht", e))?;
    }
    let _ = kind.wait();
    let meldung = meldungen.join().unwrap_or_default();
    if entwerfer.0.lock().unwrap().take().is_none() {
        return Ok(String::new());
    }
    antwort(&aus, &meldung)
}

fn antwort(aus: &[u8], meldung: &str) -> Ergebnis<String> {
    let v: serde_json::Value = serde_json::from_slice(aus).unwrap_or_default();
    let text = v["result"].as_str().unwrap_or_default().to_owned();
    if v["is_error"].as_bool() == Some(false) && !text.is_empty() {
        return Ok(text);
    }
    let grund = [text.as_str(), meldung].into_iter().find(|t| !t.is_empty()).unwrap_or("Es kam keine Antwort.").to_owned();
    Err(if grund.contains("/login") { "Claude Code ist nicht angemeldet. Öffne ein Projekt und melde dich im Terminal von Claude mit /login an.".into() } else { format!("Claude: {grund}") })
}

#[tauri::command(async)]
pub fn layout_entwerfen_abbrechen(entwerfer: State<Entwerfer>) {
    if let Some(job) = entwerfer.0.lock().unwrap().take() {
        job.beenden();
    }
}

#[cfg(test)]
mod tests {
    use super::antwort;

    #[test]
    fn antworten_von_claude() {
        assert_eq!(antwort(br#"{"is_error":false,"result":"{}"}"#, "").unwrap(), "{}");
        assert!(antwort(br#"{"is_error":true,"result":"Not logged in. Please run /login"}"#, "").unwrap_err().contains("angemeldet"));
        assert_eq!(antwort(b"", "kaputt").unwrap_err(), "Claude: kaputt");
        assert_eq!(antwort(b"", "").unwrap_err(), "Claude: Es kam keine Antwort.");
    }
}
