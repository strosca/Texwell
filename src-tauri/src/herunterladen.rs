//! Lädt einmalig ein Programm von seiner offiziellen Seite und vergleicht die Prüfsumme.

use crate::{
    dateien::{Ergebnis, fehler},
    kompilieren::prozess::{Abbruch, ausfuehren},
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

pub struct Quelle {
    pub adresse: String,
    pub groesse: u64,
    pub pruefsumme: &'static str,
    /// Steht neben dem Fortschritt.
    pub schritt: &'static str,
    pub misslungen: &'static str,
}

fn summe(datei: &Path) -> io::Result<String> {
    let mut h = Sha256::new();
    let mut leser = fs::File::open(datei)?;
    let mut stueck = vec![0; 1024 * 1024];
    loop {
        match leser.read(&mut stueck)? {
            0 => return Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect()),
            n => h.update(&stueck[..n]),
        }
    }
}

pub fn herunterladen(q: &Quelle, ziel: &Path, abbruch: &Abbruch, melden: &(dyn Fn(&str, Option<f64>) + Sync)) -> Ergebnis<()> {
    let curl = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join("System32").join("curl.exe");
    let fertig = AtomicBool::new(false);
    let e = std::thread::scope(|s| {
        s.spawn(|| {
            while !fertig.load(Ordering::Relaxed) {
                let da = fs::metadata(ziel).map_or(0, |m| m.len());
                melden(q.schritt, Some(da as f64 / q.groesse as f64));
                std::thread::sleep(Duration::from_millis(300));
            }
        });
        let e = ausfuehren(
            Command::new(curl).args(["-fsSL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "15", "--retry", "3", "-o"]).arg(ziel).arg(&q.adresse),
            Some(abbruch),
            Duration::from_secs(2 * 60 * 60),
            |_| {},
        );
        fertig.store(true, Ordering::Relaxed);
        e
    });
    if !e.map_err(|e| fehler("Der Download ließ sich nicht starten", e))?.ok {
        return Err(q.misslungen.into());
    }
    melden("Der Download wird geprüft", None);
    match summe(ziel) {
        Ok(s) if s == q.pruefsumme => Ok(()),
        _ => Err("Der Download ist beschädigt. Bitte versuche es noch mal.".into()),
    }
}
