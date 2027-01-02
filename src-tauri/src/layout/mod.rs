//! Layouts, in der Oberfläche „Vorlagen“: Aussehen neuer Projekte. Was darin steht, erzeugt die Oberfläche
//! aus den Angaben des Nutzers oder leitet es aus einem Projekt ab.
//! Hier entstehen daraus die Vorschau, der gespeicherte Ordner und das Projekt.

mod entwurf;

use crate::{
    dateien::{Ergebnis, Projekttext, atomar, fehler, name_pruefen, ohne_hilfsdateien, texte},
    kompilieren::{Art, Auftrag, Melder, Orte, Resultat, Werkstatt, texlive, uebersetzen},
    vorlagen::{einfacher_name, kopieren, neuer_ordner, ordner as vorlagenordner},
};
pub use entwurf::*;
use serde::{Deserialize, Serialize};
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

/// Bilder und andere Dateien, die unverändert aus einem Projekt oder einem Layout mitkommen.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Beilagen {
    projekt: Option<String>,
    layout: Option<String>,
    /// Neuer Pfad zu bisherigem.
    dateien: Dateien,
}

impl Beilagen {
    fn quelle(&self, vorlagen: &Path) -> Ergebnis<PathBuf> {
        match (&self.layout, &self.projekt) {
            (Some(l), _) => Ok(vorlagen.join(einfacher_name(l)?)),
            (None, Some(p)) => Ok(p.into()),
            _ => Err("Woher die Bilder kommen, fehlt.".into()),
        }
    }
    fn kopieren(&self, vorlagen: &Path, nach: &Path) -> Ergebnis<()> {
        if self.dateien.is_empty() {
            return Ok(());
        }
        // Verknüpfungen könnten aus dem Ordner hinausführen.
        let quelle = self.quelle(vorlagen)?;
        let echt = quelle.canonicalize().map_err(|e| fehler("Der Ordner mit den Bildern ist nicht erreichbar", e))?;
        for (neu, pfad) in &self.dateien {
            name_pruefen(neu).and_then(|_| name_pruefen(pfad))?;
            let nicht = |e: std::io::Error| fehler(&format!("„{pfad}“ ließ sich nicht übernehmen"), e);
            let (von, ziel) = (quelle.join(pfad).canonicalize().map_err(nicht)?, nach.join(neu));
            if !von.starts_with(&echt) {
                return Err(format!("„{pfad}“ liegt nicht im Projekt."));
            }
            fs::create_dir_all(ziel.parent().unwrap_or(nach)).and_then(|_| fs::copy(von, ziel)).map_err(nicht)?;
        }
        Ok(())
    }
}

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

/// Liegt in der Vorschau und sagt, wozu ihre Hilfsdateien gehören: zu Angaben oder zu einem bestimmten Gerüst.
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

/// Meldungen der Form `datei.tex:12: …`, auch aus Hilfsdateien wie `main.toc`.
fn hat_fehler(log: &str) -> bool {
    log.lines().any(|z| {
        z.starts_with("! ") || z.split_once(": ").and_then(|(ort, _)| ort.rsplit_once(':')).is_some_and(|(datei, n)| datei.contains('.') && !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
    })
}

fn vorschauordner(app: &AppHandle) -> Ergebnis<PathBuf> {
    app.path().app_local_data_dir().map(|o| o.join("layoutvorschau").join(crate::instanz::nummer(app).to_string())).map_err(|e| fehler("Kein Datenordner", e))
}

/// Übersetzt Dateien oder eine Vorlage in einem eigenen Ordner, nie in der Vorlage selbst.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn layout_vorschau(app: AppHandle, pult: State<Pult>, werkstatt: State<Werkstatt>, dateien: Dateien, vorlage: Option<String>, beilagen: Option<Beilagen>, auftrag: Auftrag) -> Ergebnis<Resultat> {
    let tex = texlive::finden().ok_or("LaTeX ist noch nicht eingerichtet. Texwell bietet das an, sobald ein Projekt offen ist.")?;
    // Bricht den vorigen Lauf ab, der die Sperre dann freigibt.
    let abbruch = werkstatt.anmelden();
    let _wache = pult.0.lock().unwrap();
    let ordner = vorschauordner(&app)?;
    if abbruch.ist_ab() {
        return Ok(Resultat::abgebrochen());
    }
    // Reste anderer Layouts würden die Vorschau verfälschen. Die Hilfsdateien von TeX sparen einen Durchgang.
    let art = beilagen.as_ref().map_or("angaben".into(), |b| format!("{:?} {:?}", b.projekt, b.layout));
    let weiter = vorlage.is_none() && fs::read_to_string(ordner.join(WEITER)).is_ok_and(|alt| alt == art);
    leeren(&ordner, weiter).map_err(|e| fehler("Die alte Vorschau ließ sich nicht entfernen", e))?;
    fs::create_dir_all(&ordner).map_err(|e| fehler("Der Ordner für die Vorschau ließ sich nicht anlegen", e))?;
    if let Some(name) = &vorlage {
        kopieren(&vorlagenordner(&app)?.join(einfacher_name(name)?), &ordner).map_err(|e| fehler("Kopieren fehlgeschlagen", e))?;
    }
    if let Some(b) = &beilagen {
        b.kopieren(&vorlagenordner(&app)?, &ordner)?;
    }
    schreiben(&ordner, &dateien)?;
    if vorlage.is_none() {
        fs::write(ordner.join(WEITER), &art).map_err(|e| fehler("Schreiben fehlgeschlagen", e))?;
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
    /// Alles, was nicht unter `texte` steht: Bilder, Daten, Schriften.
    andere: Vec<String>,
}

fn lesen(ordner: &Path) -> Ergebnis<Layout> {
    let angaben = fs::read(ordner.join(ANGABEN)).ok().and_then(|b| serde_json::from_slice(&b).ok());
    let texte = texte(ordner)?;
    let mut andere = ohne_hilfsdateien(ordner)?;
    andere.retain(|p| p != ANGABEN && !texte.iter().any(|t| t.pfad == *p));
    Ok(Layout { angaben, texte, andere })
}

/// Liest ein Projekt, um daraus ein Layout abzuleiten. Es bleibt unverändert und wird nicht geöffnet.
#[tauri::command(async)]
pub fn layout_quelle_lesen(pfad: String) -> Ergebnis<Layout> {
    lesen(Path::new(&pfad))
}

#[tauri::command(async)]
pub fn layout_lesen(app: AppHandle, name: String) -> Ergebnis<Layout> {
    lesen(&vorlagenordner(&app)?.join(einfacher_name(&name)?))
}

/// `alt`: unter diesem Namen lag das Layout bisher. Ohne wird nie etwas ersetzt.
/// `angaben` fehlt, wenn es aus fertigen Dateien besteht. `papierkorb` nimmt solche Dateien auf, bevor sie ersetzt werden.
fn speichern(vorlagen: &Path, name: &str, alt: Option<&str>, dateien: &Dateien, angaben: Option<&serde_json::Value>, beilagen: Option<&Beilagen>, papierkorb: impl Fn(&Path) -> Ergebnis<()>) -> Ergebnis<()> {
    let ziel = vorlagen.join(einfacher_name(name)?);
    let fuellen = |b: &Path| {
        if let Some(x) = beilagen {
            x.kopieren(vorlagen, b)?;
        }
        schreiben(b, dateien)?;
        let Some(angaben) = angaben else { return Ok(()) };
        atomar(&b.join(ANGABEN), &serde_json::to_vec_pretty(angaben).unwrap_or_default()).map_err(|e| fehler("Schreiben fehlgeschlagen", e))
    };
    let Some(alt) = alt else { return neuer_ordner(&ziel, fuellen) };
    let bisher = vorlagen.join(einfacher_name(alt)?);
    if !bisher.is_dir() {
        return Err("Diese Vorlage gibt es nicht mehr.".into());
    }
    let anders = !name.trim().eq_ignore_ascii_case(alt.trim());
    if anders && ziel.exists() {
        return Err("Diesen Namen gibt es schon.".into());
    }
    let neu = vorlagen.join(format!(".neu-{}", std::process::id()));
    let _ = fs::remove_dir_all(&neu);
    neuer_ordner(&neu, fuellen)?;
    // Aus Angaben lässt sich das Alte wieder erzeugen, aus fertigen Dateien nicht.
    if !bisher.join(ANGABEN).is_file() {
        return papierkorb(&bisher).and_then(|_| fs::rename(&neu, &ziel).map_err(|e| fehler("Die Vorlage ließ sich nicht speichern. Die bisherige liegt im Papierkorb", e))).inspect_err(|_| _ = fs::remove_dir_all(&neu));
    }
    let beiseite = vorlagen.join(format!(".alt-{}", std::process::id()));
    let _ = fs::remove_dir_all(&beiseite);
    let tauschen = fs::rename(&bisher, &beiseite).and_then(|_| fs::rename(&neu, &ziel).inspect_err(|_| _ = fs::rename(&beiseite, &bisher)));
    if let Err(e) = tauschen {
        let _ = fs::remove_dir_all(&neu);
        return Err(fehler("Die Vorlage ließ sich nicht speichern", e));
    }
    let _ = fs::remove_dir_all(&beiseite);
    Ok(())
}

#[tauri::command(async)]
pub fn layout_speichern(app: AppHandle, name: String, alt: Option<String>, dateien: Dateien, angaben: Option<serde_json::Value>, beilagen: Option<Beilagen>) -> Ergebnis<()> {
    let weg = |p: &Path| trash::delete(p).map_err(|e| fehler("Die bisherige Vorlage ließ sich nicht in den Papierkorb legen", e));
    speichern(&vorlagenordner(&app)?, &name, alt.as_deref(), &dateien, angaben.as_ref(), beilagen.as_ref(), weg)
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
        let nie = |_: &Path| -> Ergebnis<()> { panic!("nichts gehört in den Papierkorb") };
        let da = || {
            let mut n: Vec<_> = fs::read_dir(t.path()).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
            n.sort();
            n
        };
        speichern(t.path(), "Größe ß", None, &d("eins"), Some(&angaben), None, nie).unwrap();
        assert!(speichern(t.path(), "Größe ß", None, &d("zwei"), Some(&angaben), None, nie).is_err(), "Vorhandenes bleibt");
        speichern(t.path(), "Größe ß", Some("Größe ß"), &d("drei"), Some(&angaben), None, nie).unwrap();
        assert_eq!(fs::read_to_string(t.path().join("Größe ß/main.tex")).unwrap(), "drei");
        speichern(t.path(), "Neu", Some("Größe ß"), &d("vier"), Some(&angaben), None, nie).unwrap();
        assert_eq!(da(), ["Neu"]);
        fs::create_dir(t.path().join("Fremd")).unwrap();
        assert!(speichern(t.path(), "Fremd", Some("Neu"), &d("x"), Some(&angaben), None, nie).is_err());
        assert_eq!(da(), ["Fremd", "Neu"]);
        assert!(speichern(t.path(), "Weg", None, &Dateien::from([("../raus.tex".into(), "x".into())]), Some(&angaben), None, nie).is_err());

        crate::vorlagen::kopieren(&t.path().join("Neu"), &t.path().join("Kopie")).unwrap();
        assert!(!t.path().join("Kopie").join(ANGABEN).exists(), "die Angaben kommen in kein Projekt");

        let ordner = t.path().to_string_lossy().into_owned();
        assert!(projektname_pruefen(ordner.clone(), "Neu".into()).is_err() && projektname_pruefen(ordner.clone(), "a/b".into()).is_err());
        let p = projekt_aus_dateien(ordner, "Arbeit".into(), d("P")).unwrap();
        assert_eq!(fs::read_to_string(Path::new(&p).join("kapitel/a.tex")).unwrap(), "A");
    }

    #[test]
    fn fehler_im_protokoll() {
        assert!(hat_fehler("x\n./main.tex:12: Undefined control sequence.") && hat_fehler("./main.toc:1: Undefined") && hat_fehler("! Emergency stop."));
        assert!(!hat_fehler("Package babel Info: x: 12: y\nLaTeX2e <2026-11-01>\nl.3: a"));
    }

    #[test]
    fn vorlage_aus_fertigen_dateien() {
        let t = tempfile::tempdir().unwrap();
        let (projekt, vorlagen) = (t.path().join("Projekt ä"), t.path().join("vorlagen"));
        fs::create_dir_all(projekt.join("bilder")).unwrap();
        for (p, i) in [("main.tex", "alt"), ("main.aux", "x"), ("bilder/logo ü.png", "PNG"), ("messung.log", "1"), (ANGABEN, "{}")] {
            fs::write(projekt.join(p), i).unwrap();
        }
        fs::write(t.path().join("geheim.txt"), "x").unwrap();
        let l = lesen(&projekt).unwrap();
        assert_eq!((l.texte.len(), l.andere), (1, vec!["bilder/logo ü.png".to_string(), "messung.log".into()]));

        let bei = |projekt: Option<&Path>, layout: Option<&str>, pfad: &str| Beilagen { projekt: projekt.map(|p| p.to_string_lossy().into_owned()), layout: layout.map(Into::into), dateien: Dateien::from([("bilder/logo ü.png".into(), pfad.into())]) };
        let d = |text: &str| Dateien::from([("main.tex".into(), text.into())]);
        let korb = |p: &Path| fs::rename(p, t.path().join("korb")).map_err(|e| e.to_string());
        speichern(&vorlagen, "Meine", None, &d("eins"), None, Some(&bei(Some(&projekt), None, "bilder/logo ü.png")), korb).unwrap();
        // Beim Bearbeiten kommen die Bilder aus der bisherigen Fassung.
        speichern(&vorlagen, "Meine", Some("Meine"), &d("zwei"), None, Some(&bei(None, Some("Meine"), "bilder/logo ü.png")), korb).unwrap();
        assert_eq!(fs::read_to_string(vorlagen.join("Meine/main.tex")).unwrap(), "zwei");
        assert_eq!(fs::read_to_string(vorlagen.join("Meine/bilder/logo ü.png")).unwrap(), "PNG");
        assert_eq!(fs::read_to_string(t.path().join("korb/main.tex")).unwrap(), "eins");
        for falsch in ["../geheim.txt", "gibt es nicht.png"] {
            assert!(speichern(&vorlagen, "Raus", None, &d("x"), None, Some(&bei(Some(&projekt), None, falsch)), korb).is_err());
        }
        assert!(!vorlagen.join("Raus").exists());
        assert_eq!(fs::read_to_string(projekt.join("main.tex")).unwrap(), "alt", "das Projekt bleibt, wie es ist");
    }
}
