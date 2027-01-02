//! Einstellungen der App: Arbeitsordner, zuletzt geöffnete Projekte, Anordnung pro Projekt, Hell oder Dunkel.

use crate::{
    anleitung,
    dateien::{Ergebnis, atomar, fehler},
    instanz,
    pdf::Lage,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, mpsc},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};

const HOECHSTENS: usize = 12;

#[derive(Default)]
pub struct Sperre(Mutex<()>);

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(default)]
pub struct Einstellungen {
    /// Volle Pfade, das neueste Projekt zuerst.
    zuletzt: Vec<String>,
    /// Wann ein Projekt zuletzt aufging, in Millisekunden.
    geoeffnet: BTreeMap<String, u64>,
    thema: Option<String>,
    /// Größe der Oberfläche in Prozent.
    zoom: Option<u32>,
    /// Wann Texwell von selbst speichert. Leer heißt: nach einer kurzen Pause.
    autosave: Option<Autosave>,
    /// Akzentfarbe der App, leer ist die Farbe des Themes.
    akzent: Option<String>,
    /// Knopf „Formatieren“ in der Statusleiste. Leer heißt: an.
    #[serde(rename = "formatierHinweis")]
    formatier_hinweis: Option<bool>,
    #[serde(rename = "claudeFenster")]
    claude_fenster: Option<Fenstergroesse>,
    /// Das PDF als eigenes Fenster, pro Projekt.
    #[serde(rename = "pdfFenster")]
    pdf_fenster: BTreeMap<String, Lage>,
    /// Hier entstehen neue Projekte. Leer heißt: „Texwell“ in den Dokumenten.
    arbeitsordner: Option<String>,
    /// Gilt für alle Projekte.
    sprache: Spracheinstellungen,
    /// Pfad des mitgelieferten Projekts „Erste Schritte“. Leer heißt: war noch nie in der Liste.
    anleitung: Option<String>,
    layouts: BTreeMap<String, serde_json::Value>,
    projekte: BTreeMap<String, Projekteinstellungen>,
}

/// `art` ist `pause` (so lange nach dem letzten Tippen) oder `takt` (spätestens so lange nach der ersten Änderung).
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Autosave {
    art: String,
    sekunden: u32,
}

/// Fenster von Claude, in Bildpunkten. Ohne Tiefe richtet sie sich nach der App.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Fenstergroesse {
    breite: u32,
    tiefe: Option<u32>,
}

/// Rechtschreibung und Grammatik.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Spracheinstellungen {
    an: bool,
    /// Auch Stilregeln, etwa gegen Füllwörter.
    streng: bool,
    woerterbuch: Vec<String>,
    regeln: Vec<Regel>,
    ignoriert: Vec<Ignoriert>,
}

/// Eine einzelne Stelle, die nicht mehr gemeldet wird. Die Wörter daneben unterscheiden sie von anderen.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Ignoriert {
    regel: String,
    stelle: String,
    davor: String,
    danach: String,
}

/// Eine abgeschaltete Regel, mit der Erklärung vom Fund, damit man sie wiedererkennt.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Regel {
    id: String,
    text: String,
}

impl Default for Spracheinstellungen {
    fn default() -> Self {
        Self { an: true, streng: false, woerterbuch: Vec::new(), regeln: Vec::new(), ignoriert: Vec::new() }
    }
}

/// Liegt bewusst nicht im Projektordner: Ein fremdes Projekt darf sich Rechte nicht selbst geben.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Projekteinstellungen {
    /// Leer heißt: automatisch erkennen.
    haupt: Option<String>,
    engine: Option<String>,
    auto: bool,
    shell_escape: bool,
    /// Fertige Diagramme wiederverwenden.
    merken: bool,
    /// Der Nutzer hat Claude eine zensierte Kopie erlaubt und sie durchgesehen. Frühere Zustimmungen (`claude`,
    /// `claudeZugriff`) galten für das Projekt selbst und zählen nicht mehr.
    claude_kopie: bool,
    /// Etwa `de-DE`. Leer heißt: aus `babel` erkennen. `aus` heißt: hier nicht prüfen.
    sprache: Option<String>,
    /// Aufgeklappte Ordner im Dateibaum. Am Anfang sind alle zu.
    ordner: Vec<String>,
}

impl Default for Projekteinstellungen {
    fn default() -> Self {
        Self { haupt: None, engine: None, auto: true, shell_escape: false, merken: true, claude_kopie: false, sprache: None, ordner: Vec::new() }
    }
}

impl Einstellungen {
    fn laden(datei: &Path) -> Self {
        let Ok(bytes) = fs::read(datei) else { return Self::default() };
        serde_json::from_slice(&bytes).unwrap_or_else(|_| {
            // Beschädigte Datei aufheben statt überschreiben.
            let _ = fs::rename(datei, datei.with_extension("defekt.json"));
            Self::default()
        })
    }

    fn claude_erlaubt(&self, projekt: &str) -> Ergebnis<()> {
        match self.projekte.get(projekt) {
            // Mit gestarteten Programmen käme über LaTeX alles vom PC in das Projekt und damit zu Claude.
            Some(p) if p.claude_kopie && p.shell_escape => Err("Claude ist gesperrt, solange dieses Projekt Programme starten darf. Das lässt sich in den Einstellungen abschalten.".into()),
            Some(p) if p.claude_kopie => Ok(()),
            _ => Err("Claude hat keinen Zugriff auf dieses Projekt.".into()),
        }
    }

    fn braucht_anleitung(&self) -> bool {
        self.anleitung.is_none() || self.zuletzt.is_empty()
    }

    /// Ans Ende, damit die eigenen Projekte vorn bleiben. Keines fällt dafür aus der Liste.
    fn anleitung_aufnehmen(&mut self, pfad: &str) {
        if !self.zuletzt.iter().any(|p| p == pfad) {
            self.zuletzt.push(pfad.into());
        }
        self.anleitung = Some(pfad.into());
    }

    fn merken(&mut self, pfad: &str) {
        self.zuletzt.retain(|p| p != pfad);
        self.zuletzt.insert(0, pfad.into());
        self.zuletzt.truncate(HOECHSTENS);
        let jetzt = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
        self.geoeffnet.insert(pfad.into(), jetzt);
        let Self { zuletzt, geoeffnet, .. } = self;
        geoeffnet.retain(|p, _| zuletzt.contains(p));
    }
}

fn aendern(app: &AppHandle, sperre: &State<Sperre>, tun: impl FnOnce(&mut Einstellungen)) -> Ergebnis<Einstellungen> {
    let _wache = sperre.0.lock().unwrap();
    let ordner = app.path().app_config_dir().map_err(|e| fehler("Kein Einstellungsordner", e))?;
    let datei = ordner.join("einstellungen.json");
    // Ein zweites Fenster von Texwell könnte gerade dasselbe tun.
    let _riegel = instanz::warten(&ordner.join("einstellungen.sperre"));
    let mut e = Einstellungen::laden(&datei);
    let vorher = serde_json::to_vec_pretty(&e).unwrap_or_default();
    tun(&mut e);
    let nachher = serde_json::to_vec_pretty(&e).map_err(|e| fehler("Einstellungen", e))?;
    if vorher != nachher {
        fs::create_dir_all(&ordner)
            .and_then(|_| atomar(&datei, &nachher))
            .map_err(|e| fehler("Die Einstellungen ließen sich nicht speichern", e))?;
    }
    Ok(e)
}

/// Blendet Projekte aus, deren Ordner es nicht mehr gibt. Gemerkt bleiben sie: Ein Stick oder Netzlaufwerk kann wiederkommen.
fn nur_vorhandene(mut e: Einstellungen) -> Einstellungen {
    let (sender, empfaenger) = mpsc::channel();
    for p in e.zuletzt.clone() {
        let sender = sender.clone();
        std::thread::spawn(move || _ = sender.send((!Path::new(&p).is_dir(), p)));
    }
    drop(sender);
    // Ein totes Netzlaufwerk antwortet erst nach vielen Sekunden. So lange wartet der Start nicht.
    let ende = Instant::now() + Duration::from_millis(600);
    let mut weg = HashSet::new();
    while let Ok((fehlt, p)) = empfaenger.recv_timeout(ende.saturating_duration_since(Instant::now())) {
        if fehlt {
            weg.insert(p);
        }
    }
    e.zuletzt.retain(|p| !weg.contains(p));
    e
}

/// Steht dieser Ordner in „Zuletzt geöffnet“?
pub fn ist_bekannt(app: &AppHandle, sperre: &State<Sperre>, pfad: &str) -> Ergebnis<bool> {
    Ok(aendern(app, sperre, |_| {})?.zuletzt.iter().any(|p| p == pfad))
}

/// Lehnt ab, solange der Nutzer Claude den Zugriff auf dieses Projekt nicht erlaubt hat.
pub fn claude_erlaubt(app: &AppHandle, sperre: &State<Sperre>, projekt: &str) -> Ergebnis<()> {
    aendern(app, sperre, |_| {})?.claude_erlaubt(projekt)
}

fn arbeitsordner(app: &AppHandle, e: &Einstellungen) -> Ergebnis<PathBuf> {
    if let Some(ordner) = &e.arbeitsordner {
        return Ok(ordner.into());
    }
    app.path().document_dir().map(|d| d.join("Texwell")).map_err(|e| fehler("Kein Ordner für Dokumente", e))
}

/// Nimmt die Anleitung in die Liste auf: einmal für jeden, danach nur, wenn die Liste sonst leer wäre.
fn nie_leer(app: &AppHandle, sperre: &State<Sperre>, e: Einstellungen) -> Einstellungen {
    if !e.braucht_anleitung() {
        return e;
    }
    // Ohne Anleitung geht es auch. Ein gesperrter Ordner darf den Start nicht verhindern.
    let pfad = arbeitsordner(app, &e).and_then(|o| anleitung::anlegen(&o));
    pfad.and_then(|p| aendern(app, sperre, |e| e.anleitung_aufnehmen(&p.to_string_lossy()))).map_or(e, nur_vorhandene)
}

#[tauri::command(async)]
pub fn einstellungen_lesen(app: AppHandle, sperre: State<Sperre>) -> Ergebnis<Einstellungen> {
    Ok(nie_leer(&app, &sperre, nur_vorhandene(aendern(&app, &sperre, |_| {})?)))
}

#[tauri::command(async)]
pub fn arbeitsordner_lesen(app: AppHandle, sperre: State<Sperre>) -> Ergebnis<String> {
    Ok(arbeitsordner(&app, &aendern(&app, &sperre, |_| {})?)?.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn arbeitsordner_merken(app: AppHandle, sperre: State<Sperre>, pfad: String) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.arbeitsordner = Some(pfad)).map(drop)
}

#[tauri::command(async)]
pub fn projekt_merken(app: AppHandle, sperre: State<Sperre>, pfad: String) -> Ergebnis<Einstellungen> {
    aendern(&app, &sperre, |e| e.merken(&pfad)).map(nur_vorhandene)
}

#[tauri::command(async)]
pub fn projekt_vergessen(app: AppHandle, sperre: State<Sperre>, pfad: String) -> Ergebnis<Einstellungen> {
    Ok(nie_leer(&app, &sperre, nur_vorhandene(aendern(&app, &sperre, |e| e.zuletzt.retain(|p| *p != pfad))?)))
}

#[tauri::command(async)]
pub fn layout_merken(app: AppHandle, sperre: State<Sperre>, pfad: String, layout: serde_json::Value) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| {
        e.layouts.insert(pfad, layout);
    })
    .map(drop)
}

#[tauri::command(async)]
pub fn projekt_einstellen(app: AppHandle, sperre: State<Sperre>, pfad: String, werte: Projekteinstellungen) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| {
        e.projekte.insert(pfad, werte);
    })
    .map(drop)
}

#[tauri::command(async)]
pub fn sprache_merken(app: AppHandle, sperre: State<Sperre>, werte: Spracheinstellungen) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.sprache = werte).map(drop)
}

#[tauri::command(async)]
pub fn thema_merken(app: AppHandle, sperre: State<Sperre>, thema: Option<String>) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.thema = thema).map(drop)
}

#[tauri::command(async)]
pub fn zoom_merken(app: AppHandle, sperre: State<Sperre>, zoom: u32) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.zoom = Some(zoom)).map(drop)
}

#[tauri::command(async)]
pub fn akzent_merken(app: AppHandle, sperre: State<Sperre>, akzent: Option<String>) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.akzent = akzent).map(drop)
}

#[tauri::command(async)]
pub fn autosave_merken(app: AppHandle, sperre: State<Sperre>, werte: Autosave) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.autosave = Some(werte)).map(drop)
}

#[tauri::command(async)]
pub fn formatier_hinweis_merken(app: AppHandle, sperre: State<Sperre>, an: bool) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.formatier_hinweis = Some(an)).map(drop)
}

#[tauri::command(async)]
pub fn claude_fenster_merken(app: AppHandle, sperre: State<Sperre>, groesse: Fenstergroesse) -> Ergebnis<()> {
    aendern(&app, &sperre, |e| e.claude_fenster = Some(groesse)).map(drop)
}

pub fn pdf_lage(app: &AppHandle, sperre: &State<Sperre>, pfad: &str) -> Ergebnis<Option<Lage>> {
    Ok(aendern(app, sperre, |_| {})?.pdf_fenster.remove(pfad))
}

pub fn pdf_lage_merken(app: &AppHandle, sperre: &State<Sperre>, pfad: &str, lage: Lage) -> Ergebnis<()> {
    aendern(app, sperre, |e| {
        e.pdf_fenster.insert(pfad.into(), lage);
    })
    .map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zuletzt_ohne_doppelte_und_begrenzt() {
        let mut e = Einstellungen::default();
        for i in 0..20 {
            e.merken(&format!("C:\\P{i}"));
        }
        e.merken("C:\\P15");
        assert_eq!(e.zuletzt.len(), HOECHSTENS);
        assert_eq!(e.zuletzt[..2], ["C:\\P15", "C:\\P19"]);
    }

    #[test]
    fn geloeschte_projekte_fehlen_in_der_liste() {
        let t = tempfile::tempdir().unwrap();
        let da = t.path().to_string_lossy().into_owned();
        let e = Einstellungen { zuletzt: vec![t.path().join("weg").to_string_lossy().into_owned(), da.clone()], ..Default::default() };
        assert_eq!(nur_vorhandene(e).zuletzt, [da]);
    }

    #[test]
    fn anleitung_einmal_und_wenn_die_liste_leer_ist() {
        let mut e = Einstellungen::default();
        e.merken("C:\\Eigenes");
        assert!(e.braucht_anleitung());
        e.anleitung_aufnehmen("C:\\A");
        assert_eq!(e.zuletzt, ["C:\\Eigenes", "C:\\A"]);
        e.zuletzt.retain(|p| p != "C:\\A");
        assert!(!e.braucht_anleitung(), "entfernt bleibt entfernt");
        e.zuletzt.clear();
        assert!(e.braucht_anleitung());
    }

    #[test]
    fn alte_einstellungen_bleiben_lesbar() {
        let alt = r#"{"zuletzt":["C:\\P"],"thema":"dunkel","layouts":{},"projekte":{"C:\\P":{"haupt":"a.tex"}}}"#;
        let e: Einstellungen = serde_json::from_str(alt).unwrap();
        let p = &e.projekte["C:\\P"];
        assert!(p.auto && p.merken && !p.shell_escape && !p.claude_kopie && p.haupt.as_deref() == Some("a.tex"));
        let ohne: Einstellungen = serde_json::from_str(r#"{"zuletzt":[]}"#).unwrap();
        assert!(ohne.projekte.is_empty() && ohne.sprache.an && !ohne.sprache.streng);
    }

    #[test]
    fn claude_nur_mit_neuer_zustimmung() {
        let e: Einstellungen = serde_json::from_str(
            r#"{"projekte":{"C:\\Alt":{"claude":true,"claudeZugriff":true},"C:\\Neu":{"claudeKopie":true},"C:\\Nein":{"claudeKopie":false},"C:\\Programme":{"claudeKopie":true,"shellEscape":true}}}"#,
        )
        .unwrap();
        assert!(e.claude_erlaubt("C:\\Neu").is_ok());
        for ohne in ["C:\\Alt", "C:\\Nein", "C:\\Programme", "C:\\Unbekannt", "C:\\Neu\\Unterordner", ""] {
            assert!(e.claude_erlaubt(ohne).is_err(), "{ohne}");
        }
    }

    #[test]
    fn beschaedigte_datei_wird_aufgehoben() {
        let t = tempfile::tempdir().unwrap();
        let datei = t.path().join("einstellungen.json");
        fs::write(&datei, "{kaputt").unwrap();
        assert!(Einstellungen::laden(&datei).zuletzt.is_empty());
        assert_eq!(fs::read_to_string(t.path().join("einstellungen.defekt.json")).unwrap(), "{kaputt");
    }
}
