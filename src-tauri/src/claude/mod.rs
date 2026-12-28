//! Risikotest 2: das echte Claude Code in einem eingebetteten Terminal (unter Windows ConPTY).
//! Die Ausgabe geht unverändert an die Oberfläche. Zugangsdaten liest oder speichert die App nie.

use crate::dateien::{Ergebnis, fehler};
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::{
    io::{Read, Write},
    path::PathBuf,
    sync::Mutex,
};
use tauri::{
    State,
    ipc::{Channel, InvokeResponseBody},
};

struct Laufend {
    master: Box<dyn MasterPty + Send>,
    eingabe: Box<dyn Write + Send>,
    kind: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct Sitzung(Mutex<Option<Laufend>>);

fn programm() -> PathBuf {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let heim = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" });
    heim.map(|h| PathBuf::from(h).join(".local").join("bin").join(name))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| "claude".into())
}

fn groesse(spalten: u16, zeilen: u16) -> PtySize {
    PtySize { cols: spalten.max(20), rows: zeilen.max(5), pixel_width: 0, pixel_height: 0 }
}

#[tauri::command(async)]
pub fn claude_starten(
    sitzung: State<Sitzung>,
    ordner: String,
    spalten: u16,
    zeilen: u16,
    ausgabe: Channel<InvokeResponseBody>,
) -> Ergebnis<()> {
    let mut platz = sitzung.0.lock().unwrap();
    if let Some(mut alt) = platz.take() {
        let _ = alt.kind.kill();
    }
    let pty = native_pty_system().openpty(groesse(spalten, zeilen)).map_err(|e| fehler("Terminal", e))?;
    let mut befehl = CommandBuilder::new(programm());
    befehl.cwd(ordner);
    // Nur das Abo benutzen, nie über die API abrechnen.
    befehl.env_remove("ANTHROPIC_API_KEY");
    befehl.env_remove("ANTHROPIC_AUTH_TOKEN");
    befehl.env("TERM", "xterm-256color");
    befehl.env("COLORTERM", "truecolor");
    // Festes Eingabefeld unten und vollständiges Neuzeichnen gegen Textreste unter ConPTY.
    befehl.env("CLAUDE_CODE_NO_FLICKER", "1");
    befehl.env("CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT", "1");
    let mut kind = pty.slave.spawn_command(befehl).map_err(|e| fehler("Claude Code ließ sich nicht starten", e))?;
    drop(pty.slave);

    let mut leser = pty.master.try_clone_reader().map_err(|e| fehler("Terminal", e))?;
    let ende = ausgabe.clone();
    std::thread::spawn(move || {
        let mut puffer = [0u8; 16 * 1024];
        while let Ok(n @ 1..) = leser.read(&mut puffer) {
            if ausgabe.send(InvokeResponseBody::Raw(puffer[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    *platz = Some(Laufend {
        eingabe: pty.master.take_writer().map_err(|e| fehler("Terminal", e))?,
        kind: kind.clone_killer(),
        master: pty.master,
    });
    std::thread::spawn(move || {
        let _ = kind.wait();
        // Leere Nachricht: Der Prozess ist beendet.
        let _ = ende.send(InvokeResponseBody::Raw(Vec::new()));
    });
    Ok(())
}

#[tauri::command(async)]
pub fn claude_eingabe(sitzung: State<Sitzung>, text: String) -> Ergebnis<()> {
    if let Some(l) = sitzung.0.lock().unwrap().as_mut() {
        l.eingabe.write_all(text.as_bytes()).and_then(|_| l.eingabe.flush()).map_err(|e| fehler("Eingabe", e))?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn claude_groesse(sitzung: State<Sitzung>, spalten: u16, zeilen: u16) -> Ergebnis<()> {
    match sitzung.0.lock().unwrap().as_ref() {
        Some(l) => l.master.resize(groesse(spalten, zeilen)).map_err(|e| fehler("Größe", e)),
        None => Ok(()),
    }
}

#[tauri::command(async)]
pub fn claude_beenden(sitzung: State<Sitzung>) {
    if let Some(mut l) = sitzung.0.lock().unwrap().take() {
        let _ = l.kind.kill();
    }
}
