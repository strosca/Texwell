//! Atomares Schreiben: erst vollständig in eine Zwischendatei, dann austauschen.
//! Bei einem Absturz bleibt entweder der alte oder der neue Stand übrig, nie ein halber.

use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
    sync::atomic::{AtomicU32, Ordering},
    thread,
    time::Duration,
};

const VORSILBE: &str = ".~texwell-";
static NUMMER: AtomicU32 = AtomicU32::new(0);

pub fn ist_zwischendatei(name: &str) -> bool {
    name.starts_with(VORSILBE)
}

/// OneDrive und Virenscanner sperren Dateien oft für Sekundenbruchteile.
pub fn mit_geduld<T>(mut tun: impl FnMut() -> io::Result<T>) -> io::Result<T> {
    let mut pause = 20;
    loop {
        match tun() {
            Err(e) if pause < 1500 && gesperrt(&e) => {
                thread::sleep(Duration::from_millis(pause));
                pause *= 2;
            }
            ergebnis => return ergebnis,
        }
    }
}

fn gesperrt(e: &io::Error) -> bool {
    // 5: Zugriff verweigert, 32 und 33: von einem anderen Programm benutzt.
    cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

pub fn atomar(ziel: &Path, bytes: &[u8]) -> io::Result<()> {
    // Eine Verknüpfung soll bestehen bleiben, geschrieben wird ihr Ziel.
    let echt = match ziel.symlink_metadata() {
        Ok(m) if m.is_symlink() => ziel.canonicalize()?,
        _ => ziel.to_path_buf(),
    };
    let ordner = echt.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let nummer = NUMMER.fetch_add(1, Ordering::Relaxed);
    let zwischen = ordner.join(format!("{VORSILBE}{}-{nummer}", std::process::id()));

    let ergebnis = (|| {
        let mut f = OpenOptions::new().write(true).create(true).truncate(true).open(&zwischen)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        if let Ok(alt) = fs::metadata(&echt) {
            if alt.permissions().readonly() {
                return Err(io::Error::new(io::ErrorKind::PermissionDenied, "Die Datei ist schreibgeschützt."));
            }
            #[cfg(unix)]
            fs::set_permissions(&zwischen, alt.permissions())?;
        }
        mit_geduld(|| fs::rename(&zwischen, &echt))
    })();
    if ergebnis.is_err() {
        let _ = fs::remove_file(&zwischen);
    }
    ergebnis
}
