//! Claude Code als Chat (chat.rs). Angemeldet wird in einem eigenen Fenster. Zugangsdaten liest oder speichert die App nie.

pub mod chat;

use crate::dateien::{Ergebnis, fehler};
use std::{path::PathBuf, process::Command};

pub fn programm() -> PathBuf {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let heim = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" });
    heim.map(|h| PathBuf::from(h).join(".local").join("bin").join(name))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| "claude".into())
}

/// Nur das Abo benutzen, nie über die API abrechnen.
pub fn abo_erzwingen(mut entfernen: impl FnMut(&str)) {
    ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"].into_iter().for_each(&mut entfernen);
}

/// Öffnet die Anmeldung von Claude Code in einem eigenen Fenster und wartet, bis es zu ist. Ein Projekt sieht es nicht.
#[tauri::command(async)]
pub fn claude_anmelden() -> Ergebnis<()> {
    let mut befehl = Command::new(programm());
    befehl.args(["auth", "login"]).current_dir(std::env::temp_dir());
    abo_erzwingen(|name| {
        befehl.env_remove(name);
    });
    #[cfg(windows)]
    {
        const EIGENES_FENSTER: u32 = 0x10;
        std::os::windows::process::CommandExt::creation_flags(&mut befehl, EIGENES_FENSTER);
    }
    befehl.status().map(drop).map_err(|e| fehler("Claude Code ließ sich nicht starten", e))
}
