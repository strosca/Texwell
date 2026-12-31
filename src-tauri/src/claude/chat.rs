//! Claude Code als Chat: das unveränderte Programm im Modus „-p“, mit JSON-Zeilen in beide Richtungen.
//! Hier laufen die Zeilen nur durch, verstehen muss sie die Oberfläche. Angemeldet ist Claude Code selbst.

use super::{abo_erzwingen, programm};
use crate::{
    dateien::{Ergebnis, befehle::Offen, fehler, name_pruefen},
    einstellungen::{Sperre, claude_erlaubt},
    kompilieren::prozess::{job::Job, ohne_fenster},
};
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{ChildStdin, Command, Stdio},
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{
    AppHandle, Manager, State,
    ipc::{Channel, InvokeBody, Request},
};

struct Laufend {
    /// Eigene Sperre: Klemmt die Eingabe, lässt sich Claude trotzdem beenden.
    eingabe: Arc<Mutex<ChildStdin>>,
    job: Job,
}

#[derive(Default)]
pub struct Chat(Mutex<Option<Laufend>>);

/// Dokumente, die Claude nur als Datei lesen kann, etwa aus Word.
fn anhangordner(app: &AppHandle) -> Ergebnis<PathBuf> {
    let ordner = app.path().app_local_data_dir().map_err(|e| fehler("Kein Datenordner", e))?.join("anhaenge");
    fs::create_dir_all(&ordner).map_err(|e| fehler("Der Ordner für Anhänge ließ sich nicht anlegen", e))?;
    Ok(ordner)
}

/// Startet Claude Code im Projekt. Endet es, kommt als letzte Zeile `{"type":"texwell_ende","fehler":…}`.
#[tauri::command(async)]
pub fn claude_chat_starten(
    app: AppHandle,
    offen: State<Offen>,
    chat: State<Chat>,
    sperre: State<Sperre>,
    projekt: String,
    fortsetzen: Option<String>,
    ausgabe: Channel<String>,
) -> Ergebnis<()> {
    let ordner = offen.projekt(&projekt)?;
    let mut platz = chat.0.lock().unwrap();
    // Erst mit der Sperre prüfen: Wird die Zustimmung gerade zurückgenommen, beendet das auch diesen Start.
    claude_erlaubt(&app, &sperre, &projekt)?;
    if let Some(alt) = platz.take() {
        alt.job.beenden();
    }
    let mut befehl = Command::new(programm());
    befehl
        .args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages"])
        .args(["--permission-prompt-tool", "stdio", "--add-dir"])
        .arg(anhangordner(&app)?);
    if let Some(id) = fortsetzen {
        befehl.args(["--resume", &id]);
    }
    befehl.current_dir(ordner).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    abo_erzwingen(|name| {
        befehl.env_remove(name);
    });
    ohne_fenster(&mut befehl);
    let mut kind = befehl.spawn().map_err(|e| fehler("Claude Code ließ sich nicht starten", e))?;
    let job = match Job::neu(&kind, true) {
        Ok(job) => job,
        Err(e) => {
            let _ = kind.kill();
            return Err(fehler("Claude Code ließ sich nicht starten", e));
        }
    };
    let (Some(eingabe), Some(aus), Some(mut fehlerkanal)) = (kind.stdin.take(), kind.stdout.take(), kind.stderr.take()) else {
        return Err("Claude Code ließ sich nicht starten.".into());
    };
    let meldungen = std::thread::spawn(move || {
        let mut text = Vec::new();
        let _ = fehlerkanal.read_to_end(&mut text);
        String::from_utf8_lossy(&text[text.len().saturating_sub(2000)..]).trim().to_owned()
    });
    std::thread::spawn(move || {
        let mut leser = BufReader::new(aus);
        let mut roh = Vec::new();
        while matches!(leser.read_until(b'\n', &mut roh), Ok(1..)) {
            let _ = ausgabe.send(String::from_utf8_lossy(&roh).trim_end().to_owned());
            roh.clear();
        }
        let _ = kind.wait();
        let ende = serde_json::json!({ "type": "texwell_ende", "fehler": meldungen.join().unwrap_or_default() });
        let _ = ausgabe.send(ende.to_string());
    });
    *platz = Some(Laufend { eingabe: Arc::new(Mutex::new(eingabe)), job });
    Ok(())
}

#[tauri::command(async)]
pub fn claude_chat_senden(chat: State<Chat>, zeile: String) -> Ergebnis<()> {
    let eingabe = chat.0.lock().unwrap().as_ref().map(|l| l.eingabe.clone()).ok_or("Claude läuft nicht.")?;
    let mut eingabe = eingabe.lock().unwrap();
    writeln!(eingabe, "{zeile}").and_then(|_| eingabe.flush()).map_err(|e| fehler("Claude antwortet nicht", e))
}

#[tauri::command(async)]
pub fn claude_chat_beenden(chat: State<Chat>) {
    if let Some(l) = chat.0.lock().unwrap().take() {
        l.job.beenden();
    }
}

/// Kopfzeilen dürfen nur ASCII enthalten. Umlaute kommen deshalb wie in einer Adresse, als %C3%BC.
pub fn entschluesseln(name: &str) -> String {
    let mut aus = Vec::new();
    let mut rest = name.as_bytes();
    while let [erstes, weiter @ ..] = rest {
        let zeichen = weiter.get(..2).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        match (erstes, zeichen) {
            (b'%', Some(z)) => {
                aus.push(z);
                rest = &weiter[2..];
            }
            _ => {
                aus.push(*erstes);
                rest = weiter;
            }
        }
    }
    String::from_utf8_lossy(&aus).into_owned()
}

/// Legt ein Dokument für Claude ab und nennt den Pfad. Nach einer Woche räumt Texwell es weg.
#[tauri::command(async)]
pub fn claude_anhang(app: AppHandle, anfrage: Request) -> Ergebnis<String> {
    let InvokeBody::Raw(inhalt) = anfrage.body() else { return Err("Der Anhang ist leer.".into()) };
    let name = anfrage.headers().get("name").and_then(|n| n.to_str().ok()).unwrap_or_default();
    let name = entschluesseln(name);
    name_pruefen(&name)?;
    if name.contains('/') {
        return Err("Ungültiger Name.".into());
    }
    let ordner = anhangordner(&app)?;
    for alt in fs::read_dir(&ordner).into_iter().flatten().flatten() {
        let alter = alt.metadata().and_then(|m| m.modified()).ok().and_then(|m| m.elapsed().ok());
        if alter.is_some_and(|a| a > Duration::from_secs(7 * 24 * 3600)) {
            let _ = fs::remove_file(alt.path());
        }
    }
    let ziel = ordner.join(&name);
    fs::write(&ziel, inhalt).map_err(|e| fehler("Der Anhang ließ sich nicht ablegen", e))?;
    Ok(ziel.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn namen_mit_umlauten() {
        assert_eq!(entschluesseln("Pr%C3%BCfung%20100%25.docx"), "Prüfung 100%.docx");
        assert_eq!(entschluesseln("a%zz%4"), "a%zz%4");
    }
}
