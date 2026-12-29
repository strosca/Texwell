//! Rechtschreibung und Grammatik: lädt LTeX+ einmal herunter und lässt es im Hintergrund laufen.
//! Hier gehen nur Nachrichten hin und her, verstehen muss sie die Oberfläche. Kein Text verlässt den PC.

use crate::{
    dateien::{Ergebnis, fehler},
    kompilieren::prozess::{Abbruch, ausfuehren, job::Job, ohne_fenster},
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State, ipc::Channel};

const VERSION: &str = "19.0.0";
const GROESSE: u64 = 318_290_637;
const PRUEFSUMME: &str = "d754234568443b1c93220bb34d09eded8ccab6db3e1c1655b932a252f5957a76";
const FERTIG: &str = "texwell-fertig";
/// Eine Nachricht mit den Funden zu einem ganzen Kapitel ist weit kleiner.
const MAX_NACHRICHT: usize = 64 * 1024 * 1024;

struct Laufend {
    /// Damit ein verspätetes Beenden nie den Nachfolger trifft.
    nr: u64,
    eingabe: Arc<Mutex<ChildStdin>>,
    /// Endet Texwell, endet damit auch Java.
    _job: Job,
}

#[derive(Default)]
pub struct Pruefer {
    laufend: Mutex<Option<Laufend>>,
    naechste: AtomicU64,
    einrichtung: Mutex<()>,
}

fn ort(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_local_data_dir().map(|o| o.join("ltex").join(VERSION)).map_err(|e| fehler("Kein Datenordner", e))
}

fn unterordner(ordner: &Path, passt: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    fs::read_dir(ordner).ok()?.flatten().map(|e| e.path()).find(|p| passt(p))
}

/// Java und Programmordner. LTeX+ bringt sein eigenes Java mit.
fn programm(ort: &Path) -> Option<(PathBuf, PathBuf)> {
    let ltex = unterordner(ort, |p| p.join("lib").is_dir())?;
    let java = unterordner(&ltex, |p| p.join("bin").join("java.exe").is_file())?;
    ort.join(FERTIG).is_file().then(|| (java.join("bin").join("java.exe"), ltex))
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

fn laden(ziel: &Path, melden: &(dyn Fn(&str, Option<f64>) + Sync)) -> Ergebnis<()> {
    let adresse = format!("https://github.com/ltex-plus/ltex-ls-plus/releases/download/{VERSION}/ltex-ls-plus-{VERSION}-windows-x64.zip");
    let curl = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join("System32").join("curl.exe");
    let fertig = AtomicBool::new(false);
    let e = std::thread::scope(|s| {
        s.spawn(|| {
            while !fertig.load(Ordering::Relaxed) {
                let da = fs::metadata(ziel).map_or(0, |m| m.len());
                melden("Rechtschreibprüfung wird geladen", Some(da as f64 / GROESSE as f64));
                std::thread::sleep(Duration::from_millis(300));
            }
        });
        let e = ausfuehren(
            Command::new(curl).args(["-fsSL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "15", "--retry", "3", "-o"]).arg(ziel).arg(adresse),
            Some(&Abbruch::default()),
            Duration::from_secs(2 * 60 * 60),
            |_| {},
        );
        fertig.store(true, Ordering::Relaxed);
        e
    });
    if !e.map_err(|e| fehler("Der Download ließ sich nicht starten", e))?.ok {
        return Err("Die Rechtschreibprüfung ließ sich nicht laden. Dafür braucht Texwell einmal Internet und 700 MB freien Platz.".into());
    }
    melden("Der Download wird geprüft", None);
    match summe(ziel) {
        Ok(s) if s == PRUEFSUMME => Ok(()),
        _ => Err("Der Download ist beschädigt. Bitte versuche es noch mal.".into()),
    }
}

/// `ort` gehört Texwell allein. Fertig ist er erst, wenn alles entpackt ist.
fn einrichten(ort: &Path, melden: &(dyn Fn(&str, Option<f64>) + Sync)) -> Ergebnis<()> {
    if programm(ort).is_some() {
        return Ok(());
    }
    let alles = ort.parent().ok_or("Ungültiger Ort")?;
    // Reste einer abgebrochenen Einrichtung und ältere Versionen.
    if alles.exists() {
        fs::remove_dir_all(alles).map_err(|e| fehler("Reste einer früheren Einrichtung ließen sich nicht entfernen", e))?;
    }
    fs::create_dir_all(ort).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))?;
    let zip = alles.join("download.zip");
    let ergebnis = laden(&zip, melden).and_then(|_| {
        melden("Rechtschreibprüfung wird entpackt", None);
        let nicht = |e: &dyn std::fmt::Display| fehler("Das Entpacken ist fehlgeschlagen", e);
        // `extract` lässt keine Pfade zu, die aus dem Ordner führen.
        zip::ZipArchive::new(BufReader::new(fs::File::open(&zip).map_err(|e| nicht(&e))?)).and_then(|mut z| z.extract(ort)).map_err(|e| nicht(&e))?;
        fs::write(ort.join(FERTIG), "").map_err(|e| nicht(&e))
    });
    let _ = fs::remove_file(&zip);
    ergebnis?;
    programm(ort).map(drop).ok_or_else(|| "Die Rechtschreibprüfung ist unvollständig. Bitte versuche es noch mal.".into())
}

/// Liest eine Nachricht: Kopfzeilen, Leerzeile, dann so viele Bytes wie angekündigt.
fn nachricht(leser: &mut impl BufRead) -> io::Result<Option<String>> {
    let mut laenge = 0;
    loop {
        let mut zeile = String::new();
        if leser.read_line(&mut zeile)? == 0 {
            return Ok(None);
        }
        let zeile = zeile.trim_end();
        if zeile.is_empty() {
            break;
        }
        if let Some((name, wert)) = zeile.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            laenge = wert.trim().parse().map_err(io::Error::other)?;
        }
    }
    if laenge > MAX_NACHRICHT {
        return Err(io::Error::other("Nachricht zu groß"));
    }
    let mut bytes = vec![0; laenge];
    leser.read_exact(&mut bytes)?;
    Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

fn starten(ort: &Path, nr: u64, mut empfangen: impl FnMut(String) + Send + 'static) -> Ergebnis<Laufend> {
    let (java, ltex) = programm(ort).ok_or("Die Rechtschreibprüfung ist noch nicht eingerichtet.")?;
    let nicht = |e: io::Error| fehler("Die Rechtschreibprüfung ließ sich nicht starten", e);
    let mut befehl = Command::new(java);
    befehl
        // Gemessen: Mit weniger Speicher räumt Java ständig auf und wird langsam.
        .args(["-Xmx1g", "-XX:+UseSerialGC", "-Duser.language=de", "-classpath"])
        .arg(ltex.join("lib").join("*"))
        .arg("org.bsplines.ltexls.LtexLanguageServerLauncher")
        .current_dir(ort)
        .env_remove("JAVA_TOOL_OPTIONS")
        .env_remove("_JAVA_OPTIONS")
        .env_remove("CLASSPATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        // Dort stünden Teile des Textes. Texwell braucht das nicht.
        .stderr(Stdio::null());
    ohne_fenster(&mut befehl);
    let mut kind = befehl.spawn().map_err(nicht)?;
    let job = match Job::neu(&kind, true) {
        Ok(job) => job,
        Err(e) => {
            let _ = kind.kill();
            return Err(nicht(e));
        }
    };
    let (Some(eingabe), Some(aus)) = (kind.stdin.take(), kind.stdout.take()) else {
        return Err("Die Rechtschreibprüfung ließ sich nicht starten.".into());
    };
    std::thread::spawn(move || {
        let mut leser = BufReader::new(aus);
        while let Ok(Some(n)) = nachricht(&mut leser) {
            empfangen(n);
        }
        let _ = kind.kill();
        let _ = kind.wait();
        empfangen(r#"{"method":"texwell/ende"}"#.into());
    });
    Ok(Laufend { nr, eingabe: Arc::new(Mutex::new(eingabe)), _job: job })
}

fn schreiben(eingabe: &Mutex<ChildStdin>, zeile: &str) -> Ergebnis<()> {
    let mut e = eingabe.lock().unwrap_or_else(|e| e.into_inner());
    write!(e, "Content-Length: {}\r\n\r\n{zeile}", zeile.len()).and_then(|_| e.flush()).map_err(|e| fehler("Die Rechtschreibprüfung antwortet nicht", e))
}

#[tauri::command(async)]
pub fn sprache_da(app: AppHandle) -> Ergebnis<bool> {
    Ok(programm(&ort(&app)?).is_some())
}

#[tauri::command(async)]
pub fn sprache_einrichten(app: AppHandle, pruefer: State<Pruefer>) -> Ergebnis<()> {
    let Ok(_wache) = pruefer.einrichtung.try_lock() else { return Err("Die Rechtschreibprüfung wird gerade schon eingerichtet.".into()) };
    einrichten(&ort(&app)?, &|schritt, anteil| {
        let _ = app.emit("sprache-stand", (schritt, anteil));
    })
}

/// Startet LTeX+ und nennt die Nummer dieses Laufs. Jede Nachricht kommt als JSON über `ausgabe`, am Ende `{"method":"texwell/ende"}`.
#[tauri::command(async)]
pub fn sprache_starten(app: AppHandle, pruefer: State<Pruefer>, ausgabe: Channel<String>) -> Ergebnis<u64> {
    let ort = ort(&app)?;
    let mut platz = pruefer.laufend.lock().unwrap_or_else(|e| e.into_inner());
    *platz = None;
    let nr = pruefer.naechste.fetch_add(1, Ordering::Relaxed);
    *platz = Some(starten(&ort, nr, move |n| {
        let _ = ausgabe.send(n);
    })?);
    Ok(nr)
}

#[tauri::command(async)]
pub fn sprache_senden(pruefer: State<Pruefer>, nr: u64, zeile: String) -> Ergebnis<()> {
    let eingabe = pruefer.laufend.lock().unwrap_or_else(|e| e.into_inner()).as_ref().filter(|l| l.nr == nr).map(|l| l.eingabe.clone()).ok_or("Die Rechtschreibprüfung läuft nicht.")?;
    schreiben(&eingabe, &zeile)
}

#[tauri::command(async)]
pub fn sprache_beenden(pruefer: State<Pruefer>, nr: u64) {
    pruefer.laufend.lock().unwrap_or_else(|e| e.into_inner()).take_if(|l| l.nr == nr);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn liest_nachrichten_am_stueck() {
        let text = "Content-Length: 8\r\nContent-Type: x\r\n\r\n{\"ü\":1}content-length: 2\r\n\r\n{}";
        let mut leser = BufReader::with_capacity(5, text.as_bytes());
        assert_eq!(nachricht(&mut leser).unwrap().unwrap(), "{\"ü\":1}");
        assert_eq!(nachricht(&mut leser).unwrap().unwrap(), "{}");
        assert!(nachricht(&mut leser).unwrap().is_none());
        assert!(nachricht(&mut BufReader::new(&b"Content-Length: 9\r\n\r\n{}"[..])).is_err());
    }

    /// Lädt 318 MB und startet das echte Programm: cargo test --release ltex_laden_und_pruefen -- --ignored --nocapture
    #[test]
    #[ignore]
    fn ltex_laden_und_pruefen() {
        let t = tempfile::tempdir().unwrap();
        let ort = t.path().join("Prüfung ß").join("ltex").join(VERSION);
        assert!(starten(&ort, 0, |_| {}).is_err());
        einrichten(&ort, &|s, a| println!("{s} {a:?}")).unwrap();
        assert!(!ort.with_file_name("download.zip").exists());
        let (sender, empfaenger) = mpsc::channel();
        let l = starten(&ort, 0, move |n| drop(sender.send(n))).unwrap();
        schreiben(&l.eingabe, r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"processId":null,"rootUri":null,"capabilities":{}}}"#).unwrap();
        assert!(empfaenger.recv_timeout(Duration::from_secs(60)).unwrap().contains("ltex-ls-plus"));
        drop(l);
        let ende = std::iter::from_fn(|| empfaenger.recv_timeout(Duration::from_secs(20)).ok()).last().unwrap();
        assert!(ende.contains("texwell/ende"));
    }
}
