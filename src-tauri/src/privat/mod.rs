//! Privatmodus: Claude bekommt nie das Projekt, sondern eine Kopie ohne private Angaben, und kommt aus ihr nicht heraus.
//! Die echten Angaben liegen in den Daten der App, die Kopien unter `C:\ProgramData\Texwell\claude_workspace`.
//! Dort steht kein Benutzername im Pfad.

mod ersatz;
pub mod kopie;
pub mod leitung;
mod zensor;

use crate::{
    dateien::{Ergebnis, atomar, befehle::Offen, fehler},
    einstellungen::{Sperre, claude_erlaubt},
    kompilieren::{Engine, Werkstatt, prozess::ohne_fenster, texlive},
};
use kopie::{Art, Geholt, Kopie};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, MutexGuard, OnceLock},
};
use tauri::{AppHandle, Manager, State};

/// Was Texwell sich je Projekt merkt. Liegt dort, wo Claude nicht hinkommt.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Merkzettel {
    /// Name des Ordners in `claude_workspace`. Zufällig, damit er nichts verrät.
    ordner: String,
    wort: String,
    formen: Vec<String>,
    /// Private Angaben, die nicht mit `\private` markiert sind.
    begriffe: Vec<String>,
    /// Vorschläge, die der Nutzer nicht ersetzen will.
    abgelehnt: Vec<String>,
    /// Bilder, PDFs und andere Dateien, die Claude sehen darf.
    frei: Vec<String>,
}

/// Die Kopie des offenen Projekts.
#[derive(Default)]
pub struct Tresor(Mutex<Option<Kopie>>);

/// Setzt das Dokument für Claude, unabhängig vom PDF des Nutzers.
#[derive(Default)]
pub struct Nebenwerkstatt(Werkstatt, Mutex<()>);

fn kennung(text: &str) -> String {
    Sha256::digest(text.as_bytes()).iter().take(12).map(|b| format!("{b:02x}")).collect()
}

fn zettel_ort(app: &AppHandle, projekt: &Path) -> Ergebnis<PathBuf> {
    let basis = app.path().app_local_data_dir().map_err(|e| fehler("Kein Datenordner", e))?;
    Ok(basis.join("privat").join(format!("{}.json", kennung(&projekt.to_string_lossy().to_lowercase()))))
}

fn zettel_lesen(ort: &Path) -> Ergebnis<Merkzettel> {
    match fs::read(ort) {
        // Beschädigt: lieber nicht weitermachen, als eine private Angabe zu übersehen.
        Ok(b) => serde_json::from_slice(&b).map_err(|e| fehler(&format!("Die Liste der privaten Angaben ist beschädigt ({})", ort.display()), e)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Merkzettel::default()),
        Err(e) => Err(fehler("Die Liste der privaten Angaben ist nicht lesbar", e)),
    }
}

fn zettel_schreiben(ort: &Path, zettel: &Merkzettel) -> Ergebnis<()> {
    let json = serde_json::to_vec_pretty(zettel).map_err(|e| fehler("Private Angaben", e))?;
    fs::create_dir_all(ort.parent().unwrap()).and_then(|_| atomar(ort, &json)).map_err(|e| fehler("Die privaten Angaben ließen sich nicht speichern", e))
}

/// Der gemeinsame Ordner aller Kopien. Nur dieses Windows-Konto darf hinein.
fn arbeitsplatz() -> Ergebnis<PathBuf> {
    static FERTIG: OnceLock<PathBuf> = OnceLock::new();
    if let Some(p) = FERTIG.get().filter(|p| p.is_dir()) {
        return Ok(p.clone());
    }
    let daten = std::env::var_os("ProgramData").map_or_else(|| PathBuf::from(r"C:\ProgramData"), PathBuf::from);
    let ort = daten.join("Texwell").join("claude_workspace");
    let nicht = |e: &dyn std::fmt::Display| fehler("Der Ordner für Claude ließ sich nicht einrichten", e);
    fs::create_dir_all(&ort).map_err(|e| nicht(&e))?;
    if ort.symlink_metadata().is_ok_and(|m| m.file_type().is_symlink()) {
        return Err(nicht(&"Dort liegt eine Verknüpfung."));
    }
    abriegeln(&ort).map_err(|e| nicht(&e))?;
    Ok(FERTIG.get_or_init(|| ort).clone())
}

/// Nimmt allen anderen Konten den Zugriff. Windows selbst behält ihn.
fn abriegeln(ort: &Path) -> Ergebnis<()> {
    let system = std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from).join("System32");
    let mut wer = Command::new(system.join("whoami.exe"));
    wer.args(["/user", "/fo", "csv", "/nh"]);
    ohne_fenster(&mut wer);
    let aus = wer.output().map_err(|e| e.to_string())?.stdout;
    let aus = String::from_utf8_lossy(&aus);
    let konto = aus.trim().rsplit(',').next().map(|s| s.trim_matches('"')).filter(|s| s.starts_with("S-1-")).ok_or("Windows nennt das Konto nicht.")?;
    let mut rechte = Command::new(system.join("icacls.exe"));
    rechte.arg(ort).args(["/inheritance:r", "/grant:r", &format!("*{konto}:(OI)(CI)F"), "*S-1-5-18:(OI)(CI)F", "/q"]);
    ohne_fenster(&mut rechte);
    let r = rechte.output().map_err(|e| e.to_string())?;
    if r.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&r.stderr).trim().to_owned()) }
}

impl Tresor {
    pub fn sperren(&self) -> MutexGuard<'_, Option<Kopie>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Die Kopie dieses Projekts, beim ersten Mal frisch angelegt.
    fn mit<T>(&self, app: &AppHandle, projekt: &Path, tun: impl FnOnce(&mut Kopie) -> Ergebnis<T>) -> Ergebnis<T> {
        let mut platz = self.sperren();
        if platz.as_ref().is_none_or(|k| k.projekt != projekt) {
            let ort = zettel_ort(app, projekt)?;
            let mut zettel = zettel_lesen(&ort)?;
            if zettel.ordner.len() != 24 || !zettel.ordner.bytes().all(|b| b.is_ascii_hexdigit()) {
                zettel.ordner = kennung(&format!("{:?} {} {:?}", std::time::SystemTime::now(), std::process::id(), std::ptr::from_ref(&zettel)));
                zettel_schreiben(&ort, &zettel)?;
            }
            *platz = Some(Kopie::neu(projekt, &arbeitsplatz()?.join(&zettel.ordner), zettel)?);
        }
        tun(platz.as_mut().unwrap())
    }

    /// Der Ordner, in dem Claude für dieses Projekt läuft.
    pub fn ordner(&self, app: &AppHandle, projekt: &Path) -> Ergebnis<PathBuf> {
        self.mit(app, projekt, |k| Ok(k.ordner.clone()))
    }
}

#[derive(Serialize)]
pub struct Eintrag {
    pfad: String,
    art: Art,
    groesse: u64,
}

/// Was die Durchsicht zeigt.
#[derive(Serialize)]
pub struct Ansicht {
    begriffe: Vec<String>,
    abgelehnt: Vec<String>,
    frei: Vec<String>,
    /// Alles außer Text.
    dateien: Vec<Eintrag>,
}

/// Liest nur. Dafür braucht es noch keine Zustimmung.
#[tauri::command(async)]
pub fn privat_ansehen(app: AppHandle, offen: State<Offen>, projekt: String) -> Ergebnis<Ansicht> {
    let wurzel = offen.projekt(&projekt)?;
    let z = zettel_lesen(&zettel_ort(&app, &wurzel)?)?;
    let dateien = kopie::dateien(&wurzel)?.into_iter().filter(|d| d.1 != Art::Text);
    let dateien = dateien.map(|(pfad, art)| Eintrag { groesse: fs::metadata(wurzel.join(&pfad)).map_or(0, |m| m.len()), pfad, art }).collect();
    Ok(Ansicht { begriffe: z.begriffe, abgelehnt: z.abgelehnt, frei: z.frei, dateien })
}

#[tauri::command(async)]
pub fn privat_merken(app: AppHandle, offen: State<Offen>, tresor: State<Tresor>, projekt: String, begriffe: Vec<String>, abgelehnt: Vec<String>, frei: Vec<String>) -> Ergebnis<()> {
    let wurzel = offen.projekt(&projekt)?;
    let ort = zettel_ort(&app, &wurzel)?;
    let mut platz = tresor.sperren();
    let da = platz.as_mut().filter(|k| k.projekt == wurzel);
    let mut z = match &da {
        Some(k) => k.zettel.clone(),
        None => zettel_lesen(&ort)?,
    };
    (z.begriffe, z.abgelehnt, z.frei) = (begriffe, abgelehnt, frei);
    zettel_schreiben(&ort, &z)?;
    if let Some(k) = da {
        k.zettel = z;
    }
    Ok(())
}

/// Bringt die Kopie auf den neuesten Stand. Ohne diesen Schritt geht keine Nachricht hinaus.
#[tauri::command(async)]
pub fn privat_stellen(app: AppHandle, offen: State<Offen>, sperre: State<Sperre>, tresor: State<Tresor>, projekt: String) -> Ergebnis<bool> {
    let wurzel = offen.projekt(&projekt)?;
    claude_erlaubt(&app, &sperre, &projekt)?;
    tresor.mit(&app, &wurzel, |k| {
        let vorher = (k.zettel.formen.len(), k.zettel.wort.clone());
        let anders = k.stellen();
        k.zettel.formen = k.zensor.formen().to_vec();
        if vorher != (k.zettel.formen.len(), k.zettel.wort.clone()) {
            zettel_schreiben(&zettel_ort(&app, &wurzel)?, &k.zettel)?;
        }
        anders
    })
}

/// Überträgt Claudes Änderungen ins Projekt.
#[tauri::command(async)]
pub fn privat_holen(offen: State<Offen>, tresor: State<Tresor>, projekt: String) -> Ergebnis<Geholt> {
    let wurzel = offen.projekt(&projekt)?;
    match tresor.sperren().as_mut().filter(|k| k.projekt == wurzel) {
        Some(k) => k.holen(),
        None => Ok(Geholt::default()),
    }
}

/// Setzt das Dokument aus der Kopie und legt PDF und Meldungen hinein.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn privat_setzen(app: AppHandle, offen: State<Offen>, sperre: State<Sperre>, tresor: State<Tresor>, werkstatt: State<Nebenwerkstatt>, projekt: String, haupt: String, engine: Engine) -> Ergebnis<()> {
    let wurzel = offen.projekt(&projekt)?;
    claude_erlaubt(&app, &sperre, &projekt)?;
    let Some(tex) = texlive::finden() else { return Ok(()) };
    // Ein neuer Auftrag löst den alten ab.
    let abbruch = werkstatt.0.anmelden();
    let _einer = werkstatt.1.lock().unwrap_or_else(|e| e.into_inner());
    let gleiche = |k: &&mut Kopie| k.projekt == wurzel && k.gestellt;
    let Some((bau, innen)) = tresor.sperren().as_mut().filter(gleiche).map(|k| k.zum_setzen(&haupt)).transpose()? else { return Ok(()) };
    let Some((pdf, log)) = kopie::setzen(&tex, &bau, &innen, engine, &abbruch)? else { return Ok(()) };
    tresor.sperren().as_mut().filter(gleiche).map_or(Ok(()), |k| k.ergebnis(&innen, pdf, &log))
}

/// Löscht die Kopie, wenn der Nutzer den Zugriff zurücknimmt. Seine Liste der privaten Angaben bleibt.
#[tauri::command(async)]
pub fn privat_loeschen(app: AppHandle, offen: State<Offen>, tresor: State<Tresor>, werkstatt: State<Nebenwerkstatt>, projekt: String) -> Ergebnis<()> {
    let wurzel = offen.projekt(&projekt)?;
    werkstatt.0.abbrechen();
    let _einer = werkstatt.1.lock().unwrap_or_else(|e| e.into_inner());
    let mut platz = tresor.sperren();
    *platz = None;
    let name = zettel_lesen(&zettel_ort(&app, &wurzel)?)?.ordner;
    if name.len() != 24 || !name.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Ok(());
    }
    let ort = arbeitsplatz()?.join(name);
    // Ein eben beendetes Claude hält seinen Ordner noch kurz fest.
    for _ in 0..10 {
        if !ort.exists() || fs::remove_dir_all(&ort).is_ok() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(150));
    }
    match fs::remove_dir_all(ort) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(fehler("Die Kopie für Claude ließ sich nicht löschen", e)),
        _ => Ok(()),
    }
}
