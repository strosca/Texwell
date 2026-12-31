//! Layouts: Aussehen neuer Projekte. Was darin steht, erzeugt die Oberfläche aus den Angaben des Nutzers.
//! Hier entstehen daraus die Vorschau, der gespeicherte Ordner und das Projekt.

mod entwurf;

use crate::{
    dateien::{Ergebnis, Projekttext, atomar, fehler, name_pruefen, texte},
    kompilieren::{Art, Auftrag, Melder, Orte, Resultat, Werkstatt, texlive, uebersetzen},
    vorlagen::{einfacher_name, kopieren, neuer_ordner, ordner as vorlagenordner},
};
pub use entwurf::*;
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State, ipc::Response};

type Dateien = BTreeMap<String, String>;
/// Die Angaben, aus denen ein Layout entstand. `kopieren` lässt sie aus, sie kommen also in kein Projekt.
pub const ANGABEN: &str = ".texwell-layout.json";

/// Immer nur eine Vorschau zugleich.
#[derive(Default)]
pub struct Pult(Mutex<()>);

fn schreiben(ordner: &Path, dateien: &Dateien) -> Ergebnis<()> {
    for (pfad, text) in dateien {
        name_pruefen(pfad)?;
        let datei = ordner.join(pfad);
        fs::create_dir_all(datei.parent().unwrap_or(ordner)).and_then(|_| fs::write(&datei, text)).map_err(|e| fehler("Schreiben fehlgeschlagen", e))?;
    }
    Ok(())
}

/// Liegt in der Vorschau, wenn ihre Hilfsdateien aus Angaben stammen.
const WEITER: &str = ".angaben";

fn leeren(ordner: &Path, hilfsdateien_behalten: bool) -> std::io::Result<()> {
    if !hilfsdateien_behalten {
        return if ordner.exists() { fs::remove_dir_all(ordner) } else { Ok(()) };
    }
    for e in fs::read_dir(ordner)?.flatten() {
        if e.file_name() == ".texwell" {
            continue;
        }
        if e.file_type()?.is_dir() { fs::remove_dir_all(e.path())? } else { fs::remove_file(e.path())? }
    }
    Ok(())
}

/// Meldungen der Form `datei.tex:12: …`.
fn hat_fehler(log: &str) -> bool {
    log.lines().any(|z| z.split_once(".tex:").is_some_and(|(_, r)| r.split_once(": ").is_some_and(|(n, _)| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))) || z.starts_with("! "))
}

fn vorschauordner(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_local_data_dir().map(|o| o.join("layoutvorschau")).map_err(|e| fehler("Kein Datenordner", e))
}

/// Übersetzt Dateien oder eine Vorlage in einem eigenen Ordner, nie in der Vorlage selbst.
#[tauri::command(async)]
pub fn layout_vorschau(app: AppHandle, pult: State<Pult>, werkstatt: State<Werkstatt>, dateien: Dateien, vorlage: Option<String>, auftrag: Auftrag) -> Ergebnis<Resultat> {
    let tex = texlive::finden().ok_or("LaTeX ist noch nicht eingerichtet. Texwell bietet das an, sobald ein Projekt offen ist.")?;
    // Bricht den vorigen Lauf ab, der die Sperre dann freigibt.
    let abbruch = werkstatt.anmelden();
    let _wache = pult.0.lock().unwrap();
    let ordner = vorschauordner(&app)?;
    if abbruch.ist_ab() {
        return Ok(Resultat::abgebrochen());
    }
    // Reste anderer Layouts würden die Vorschau verfälschen. Die Hilfsdateien von TeX sparen einen Durchgang.
    let weiter = vorlage.is_none() && ordner.join(WEITER).is_file();
    leeren(&ordner, weiter).map_err(|e| fehler("Die alte Vorschau ließ sich nicht entfernen", e))?;
    fs::create_dir_all(&ordner).map_err(|e| fehler("Der Ordner für die Vorschau ließ sich nicht anlegen", e))?;
    if let Some(name) = &vorlage {
        kopieren(&vorlagenordner(&app)?.join(einfacher_name(name)?), &ordner).map_err(|e| fehler("Kopieren fehlgeschlagen", e))?;
    }
    schreiben(&ordner, &dateien)?;
    if vorlage.is_none() {
        fs::write(ordner.join(WEITER), "").map_err(|e| fehler("Schreiben fehlgeschlagen", e))?;
    }
    let auftrag = Auftrag { shell_escape: false, merken: false, neu: false, ..auftrag };
    let melder = Melder { schritt: &|_| {}, anteil: &|_| {}, zwischenstand: &|| _ = app.emit("layout-zwischenstand", &auftrag.haupt) };
    let mut r = uebersetzen(&tex, &ordner, &auftrag, &werkstatt, &abbruch, &melder)?;
    // Hilfsdateien des vorigen Layouts können Fehler auslösen, die es gar nicht gibt.
    if weiter && r.art != Art::Abgebrochen && (r.art == Art::Fehler || hat_fehler(&r.log)) {
        r = uebersetzen(&tex, &ordner, &Auftrag { neu: true, ..auftrag.clone() }, &werkstatt, &abbruch, &melder)?;
    }
    if r.art == Art::Fehler && r.pdf_trotzdem {
        Orte::neu(&ordner, &auftrag.haupt)?.uebernehmen()?;
    }
    Ok(r)
}

#[tauri::command(async)]
pub fn layout_pdf(app: AppHandle, haupt: String) -> Ergebnis<Response> {
    Ok(Response::new(fs::read(Orte::neu(&vorschauordner(&app)?, &haupt)?.anzeige("pdf")).unwrap_or_default()))
}

#[derive(Serialize)]
pub struct Layout {
    /// Fehlt bei Vorlagen aus Ordnern und ZIP-Dateien.
    angaben: Option<serde_json::Value>,
    texte: Vec<Projekttext>,
}

#[tauri::command(async)]
pub fn layout_lesen(app: AppHandle, name: String) -> Ergebnis<Layout> {
    let ordner = vorlagenordner(&app)?.join(einfacher_name(&name)?);
    let angaben = fs::read(ordner.join(ANGABEN)).ok().and_then(|b| serde_json::from_slice(&b).ok());
    Ok(Layout { angaben, texte: texte(&ordner)? })
}

/// `alt`: unter diesem Namen lag das Layout bisher. Ohne wird nie etwas ersetzt.
fn speichern(vorlagen: &Path, name: &str, alt: Option<&str>, dateien: &Dateien, angaben: &serde_json::Value) -> Ergebnis<()> {
    let ziel = vorlagen.join(einfacher_name(name)?);
    let fuellen = |b: &Path| {
        schreiben(b, dateien)?;
        atomar(&b.join(ANGABEN), &serde_json::to_vec_pretty(angaben).unwrap_or_default()).map_err(|e| fehler("Schreiben fehlgeschlagen", e))
    };
    let Some(alt) = alt else { return neuer_ordner(&ziel, fuellen) };
    let bisher = vorlagen.join(einfacher_name(alt)?);
    if !bisher.join(ANGABEN).is_file() {
        return Err("Dieses Layout lässt sich nicht ersetzen, weil es nicht aus Angaben entstanden ist.".into());
    }
    let anders = !name.trim().eq_ignore_ascii_case(alt.trim());
    if anders && ziel.exists() {
        return Err("Diesen Namen gibt es schon.".into());
    }
    let neu = vorlagen.join(format!(".neu-{}", std::process::id()));
    let _ = fs::remove_dir_all(&neu);
    neuer_ordner(&neu, fuellen)?;
    let beiseite = vorlagen.join(format!(".alt-{}", std::process::id()));
    let _ = fs::remove_dir_all(&beiseite);
    let tauschen = fs::rename(&bisher, &beiseite).and_then(|_| fs::rename(&neu, &ziel).inspect_err(|_| _ = fs::rename(&beiseite, &bisher)));
    if let Err(e) = tauschen {
        let _ = fs::remove_dir_all(&neu);
        return Err(fehler("Das Layout ließ sich nicht speichern", e));
    }
    let _ = fs::remove_dir_all(&beiseite);
    Ok(())
}

#[tauri::command(async)]
pub fn layout_speichern(app: AppHandle, name: String, alt: Option<String>, dateien: Dateien, angaben: serde_json::Value) -> Ergebnis<()> {
    speichern(&vorlagenordner(&app)?, &name, alt.as_deref(), &dateien, &angaben)
}

fn projektordner(arbeitsordner: &str, name: &str) -> Ergebnis<PathBuf> {
    let ziel = Path::new(arbeitsordner).join(einfacher_name(name)?);
    if ziel.symlink_metadata().is_ok() { Err("Diesen Namen gibt es schon.".into()) } else { Ok(ziel) }
}

/// Sagt schon vor dem Einrichten, ob der Name geht.
#[tauri::command(async)]
pub fn projektname_pruefen(arbeitsordner: String, name: String) -> Ergebnis<()> {
    projektordner(&arbeitsordner, &name).map(drop)
}

/// Legt ein Projekt aus fertigen Dateien an und nennt seinen Pfad.
#[tauri::command(async)]
pub fn projekt_aus_dateien(arbeitsordner: String, name: String, dateien: Dateien) -> Ergebnis<String> {
    let ziel = projektordner(&arbeitsordner, &name)?;
    neuer_ordner(&ziel, |b| schreiben(b, &dateien))?;
    Ok(ziel.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_speichern_ersetzen_und_umbenennen() {
        let t = tempfile::tempdir().unwrap();
        let d = |text: &str| Dateien::from([("main.tex".into(), text.into()), ("kapitel/a.tex".into(), "A".into())]);
        let angaben = serde_json::json!({ "groesse": 12 });
        let da = || {
            let mut n: Vec<_> = fs::read_dir(t.path()).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
            n.sort();
            n
        };
        speichern(t.path(), "Größe ß", None, &d("eins"), &angaben).unwrap();
        assert!(speichern(t.path(), "Größe ß", None, &d("zwei"), &angaben).is_err(), "Vorhandenes bleibt");
        speichern(t.path(), "Größe ß", Some("Größe ß"), &d("drei"), &angaben).unwrap();
        assert_eq!(fs::read_to_string(t.path().join("Größe ß/main.tex")).unwrap(), "drei");
        speichern(t.path(), "Neu", Some("Größe ß"), &d("vier"), &angaben).unwrap();
        assert_eq!(da(), ["Neu"]);
        // Eine Vorlage aus einem Ordner hat keine Angaben, die ersetzt niemand.
        fs::create_dir(t.path().join("Fremd")).unwrap();
        assert!(speichern(t.path(), "Fremd", Some("Fremd"), &d("x"), &angaben).is_err());
        assert!(speichern(t.path(), "Fremd", Some("Neu"), &d("x"), &angaben).is_err());
        assert_eq!(da(), ["Fremd", "Neu"]);
        assert!(speichern(t.path(), "Weg", None, &Dateien::from([("../raus.tex".into(), "x".into())]), &angaben).is_err());

        crate::vorlagen::kopieren(&t.path().join("Neu"), &t.path().join("Kopie")).unwrap();
        assert!(!t.path().join("Kopie").join(ANGABEN).exists(), "die Angaben kommen in kein Projekt");

        let ordner = t.path().to_string_lossy().into_owned();
        assert!(projektname_pruefen(ordner.clone(), "Neu".into()).is_err() && projektname_pruefen(ordner.clone(), "a/b".into()).is_err());
        let p = projekt_aus_dateien(ordner, "Arbeit".into(), d("P")).unwrap();
        assert_eq!(fs::read_to_string(Path::new(&p).join("kapitel/a.tex")).unwrap(), "A");
    }
}
