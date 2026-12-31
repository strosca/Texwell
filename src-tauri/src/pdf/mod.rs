//! Das PDF in einem eigenen Fenster, etwa auf einem zweiten Bildschirm. Wo es lag, merkt sich Texwell pro Projekt.

use crate::{
    dateien::{Ergebnis, fehler},
    einstellungen::{Sperre, pdf_lage, pdf_lage_merken},
};
use serde::{Deserialize, Serialize};
use std::{
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::sleep,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const NAME: &str = "pdf";
/// So viel der Kopfleiste muss zu sehen sein, damit sich das Fenster noch greifen lässt.
const GRIFF: i32 = 100;
const KOPF: i32 = 40;

/// Ort in Bildpunkten des Bildschirms, Größe ohne dessen Skalierung. So stimmt sie auch auf einem anderen.
#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default)]
pub struct Lage {
    offen: bool,
    x: i32,
    y: i32,
    breite: f64,
    hoehe: f64,
    maximiert: bool,
}

/// `bau`: Fenster öffnen und schließen immer nacheinander. Den nimmt nie der Hauptfaden, sonst warten beide aufeinander.
#[derive(Default)]
pub struct Pdffenster {
    bau: Mutex<()>,
    projekt: Mutex<String>,
}

/// Ein Bildschirm ohne Taskleiste, oder ein Fenster darauf.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Flaeche {
    x: i32,
    y: i32,
    breite: i32,
    hoehe: i32,
    skala: f64,
}

/// Der Bildschirm, auf dem die Kopfleiste des Fensters liegt. `None`, wenn sie nirgends mehr zu greifen wäre.
fn bildschirm_mit(lage: &Lage, bildschirme: &[Flaeche]) -> Option<Flaeche> {
    let sichtbar = |b: &Flaeche| {
        let breit = (lage.x + (lage.breite * b.skala) as i32).min(b.x + b.breite) - lage.x.max(b.x);
        if lage.y > b.y - KOPF && lage.y < b.y + b.hoehe - KOPF { breit } else { 0 }
    };
    bildschirme.iter().copied().filter(|b| sichtbar(b) >= GRIFF).max_by_key(sichtbar)
}

/// Wo das Fenster aufgeht: wo es war, sonst mitten auf dem Bildschirm, auf dem Texwell nicht liegt.
fn platz(lage: Option<&Lage>, bildschirme: &[Flaeche], haupt: usize) -> Option<Flaeche> {
    let lage = lage.filter(|l| l.breite >= 1.0 && l.hoehe >= 1.0);
    let auf = |b: Flaeche, breite: f64, hoehe: f64| (((breite * b.skala).round() as i32).min(b.breite), ((hoehe * b.skala).round() as i32).min(b.hoehe));
    if let Some(l) = lage
        && let Some(b) = bildschirm_mit(l, bildschirme)
    {
        let (breite, hoehe) = auf(b, l.breite, l.hoehe);
        return Some(Flaeche { x: l.x, y: l.y.max(b.y), breite, hoehe, skala: b.skala });
    }
    let b = bildschirme.iter().enumerate().find(|(i, _)| *i != haupt).map(|(_, b)| *b).or(bildschirme.get(haupt).copied())?;
    let (breite, hoehe) = match lage {
        Some(l) => auf(b, l.breite, l.hoehe),
        None => auf(b, 900.0, f64::from(b.hoehe) / b.skala * 0.94),
    };
    Some(Flaeche { x: b.x + (b.breite - breite) / 2, y: b.y + (b.hoehe - hoehe) / 2, breite, hoehe, skala: b.skala })
}

fn bildschirme(app: &AppHandle) -> (Vec<Flaeche>, usize) {
    let alle = app.available_monitors().unwrap_or_default();
    let mein = app.get_webview_window("main").and_then(|f| f.current_monitor().ok().flatten()).map(|m| *m.position());
    let haupt = alle.iter().position(|m| Some(*m.position()) == mein).unwrap_or(0);
    let flaechen = alle.iter().map(|m| {
        let (o, g) = (m.work_area().position, m.work_area().size);
        Flaeche { x: o.x, y: o.y, breite: g.width as i32, hoehe: g.height as i32, skala: m.scale_factor() }
    });
    (flaechen.collect(), haupt)
}

fn lage_sichern(fenster: &WebviewWindow, projekt: &str, offen: bool) -> Ergebnis<()> {
    let app = fenster.app_handle();
    let sperre = app.state::<Sperre>();
    let alt = pdf_lage(app, &sperre, projekt)?.unwrap_or_default();
    let mut lage = Lage { offen, ..alt };
    // Minimiert nennt Windows einen Ort weit außerhalb.
    if !fenster.is_minimized().unwrap_or(false)
        && let (Ok(ort), Ok(groesse), Ok(skala), Ok(maximiert)) = (fenster.outer_position(), fenster.inner_size(), fenster.scale_factor(), fenster.is_maximized())
    {
        lage.maximiert = maximiert;
        if !maximiert {
            (lage.x, lage.y) = (ort.x, ort.y);
            (lage.breite, lage.hoehe) = (f64::from(groesse.width) / skala, f64::from(groesse.height) / skala);
        } else if let Ok(Some(m)) = fenster.current_monitor() {
            // Maximiert zählt nur, auf welchem Bildschirm. Die Größe davor bleibt.
            let b = m.work_area();
            let hier = Flaeche { x: b.position.x, y: b.position.y, breite: b.size.width as i32, hoehe: b.size.height as i32, skala };
            if bildschirm_mit(&lage, &[hier]).is_none()
                && let Some(neu) = platz(None, &[hier], 0)
            {
                (lage.x, lage.y) = (neu.x, neu.y);
                (lage.breite, lage.hoehe) = (f64::from(neu.breite) / skala, f64::from(neu.hoehe) / skala);
            }
        }
    }
    pdf_lage_merken(app, &sperre, projekt, lage)
}

/// Schließt ein offenes PDF-Fenster und wartet, bis es wirklich weg ist. Vorher ist sein Name noch vergeben.
fn abbauen(app: &AppHandle, projekt: &str, offen: bool) -> Ergebnis<()> {
    let Some(fenster) = app.get_webview_window(NAME) else { return Ok(()) };
    let gesichert = lage_sichern(&fenster, projekt, offen);
    fenster.destroy().map_err(|e| fehler("Das PDF-Fenster ließ sich nicht schließen", e))?;
    let bis = Instant::now() + Duration::from_secs(3);
    while app.get_webview_window(NAME).is_some() && Instant::now() < bis {
        sleep(Duration::from_millis(10));
    }
    gesichert
}

/// Holt es vor andere Fenster, ohne dass der Cursor den Text verlässt.
fn hervorholen(fenster: &WebviewWindow) {
    if fenster.is_minimized().unwrap_or(false) {
        let _ = fenster.unminimize();
    }
    let _ = fenster.set_always_on_top(true).and_then(|_| fenster.set_always_on_top(false));
}

#[tauri::command(async)]
pub fn pdf_fenster_oeffnen(app: AppHandle, sperre: State<Sperre>, stand: State<Pdffenster>, projekt: String, name: String) -> Ergebnis<()> {
    let _wache = stand.bau.lock().unwrap();
    let vorher = stand.projekt.lock().unwrap().clone();
    if let Some(fenster) = app.get_webview_window(NAME) {
        if vorher == projekt {
            hervorholen(&fenster);
            return Ok(());
        }
        abbauen(&app, &vorher, true)?;
    }
    let nicht = |e: tauri::Error| fehler("Das PDF-Fenster ließ sich nicht öffnen", e);
    let lage = pdf_lage(&app, &sperre, &projekt)?;
    let (alle, haupt) = bildschirme(&app);
    let fenster = WebviewWindowBuilder::new(&app, NAME, WebviewUrl::App("index.html?pdf".into()))
        .title(format!("PDF – {name}"))
        .decorations(false)
        .disable_drag_drop_handler()
        .inner_size(900.0, 900.0)
        .min_inner_size(420.0, 300.0)
        .visible(false)
        .build()
        .map_err(nicht)?;
    *stand.projekt.lock().unwrap() = projekt.clone();
    if let Some(p) = platz(lage.as_ref(), &alle, haupt) {
        // Erst auf den richtigen Bildschirm, dann die Größe: Beim Wechsel rechnet Windows sie auf dessen Skalierung um.
        let _ = fenster.set_position(PhysicalPosition::new(p.x, p.y));
        let _ = fenster.set_size(PhysicalSize::new(p.breite as u32, p.hoehe as u32));
        let _ = fenster.set_position(PhysicalPosition::new(p.x, p.y));
    }
    if lage.is_some_and(|l| l.maximiert) {
        let _ = fenster.maximize();
    }
    fenster.show().map_err(nicht)?;
    let (griff, meins, von_hand) = (fenster.clone(), projekt.clone(), AtomicBool::new(false));
    fenster.on_window_event(move |e| match e {
        // Vom Nutzer geschlossen heißt: wieder andocken.
        WindowEvent::CloseRequested { .. } => {
            von_hand.store(true, Ordering::Relaxed);
            let _ = lage_sichern(&griff, &meins, false);
        }
        WindowEvent::Destroyed if von_hand.load(Ordering::Relaxed) => _ = griff.app_handle().emit_to("main", "pdf-fenster-zu", &meins),
        _ => {}
    });
    lage_sichern(&fenster, &projekt, true)
}

/// `andocken`: Beim nächsten Öffnen des Projekts liegt das PDF wieder in Texwell.
#[tauri::command(async)]
pub fn pdf_fenster_schliessen(app: AppHandle, sperre: State<Sperre>, stand: State<Pdffenster>, projekt: String, andocken: bool) -> Ergebnis<()> {
    let _wache = stand.bau.lock().unwrap();
    let offen = stand.projekt.lock().unwrap().clone();
    if app.get_webview_window(NAME).is_some() {
        abbauen(&app, &offen, !andocken)?;
    }
    if andocken && let Some(l) = pdf_lage(&app, &sperre, &projekt)? {
        pdf_lage_merken(&app, &sperre, &projekt, Lage { offen: false, ..l })?;
    }
    Ok(())
}

/// Das PDF-Fenster meldet, dass es verschoben oder in der Größe geändert wurde.
#[tauri::command(async)]
pub fn pdf_fenster_merken(app: AppHandle, stand: State<Pdffenster>) -> Ergebnis<()> {
    let _wache = stand.bau.lock().unwrap();
    let projekt = stand.projekt.lock().unwrap().clone();
    app.get_webview_window(NAME).map_or(Ok(()), |f| lage_sichern(&f, &projekt, true))
}

#[tauri::command(async)]
pub fn pdf_fenster_zeigen(app: AppHandle) {
    if let Some(f) = app.get_webview_window(NAME) {
        hervorholen(&f);
    }
}

/// Ohne Hauptfenster darf keines übrig bleiben.
pub fn mit_beenden(app: &AppHandle) {
    if let Some(f) = app.get_webview_window(NAME) {
        let _ = f.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LINKS: Flaeche = Flaeche { x: 0, y: 0, breite: 1920, hoehe: 1040, skala: 1.0 };
    const RECHTS: Flaeche = Flaeche { x: 1920, y: -200, breite: 3840, hoehe: 2100, skala: 2.0 };

    fn lage(x: i32, y: i32) -> Lage {
        Lage { offen: true, x, y, breite: 800.0, hoehe: 1000.0, maximiert: false }
    }

    #[test]
    fn beim_ersten_mal_auf_dem_anderen_bildschirm() {
        let p = platz(None, &[LINKS, RECHTS], 0).unwrap();
        assert_eq!((p.breite, p.skala), (1800, 2.0));
        assert!(p.x >= 1920 && p.y >= -200 && p.x + p.breite <= 5760 && p.y + p.hoehe <= 1900);
        assert!(platz(None, &[LINKS, RECHTS], 1).unwrap().x < 1920);
        let nur_einer = platz(None, &[LINKS], 0).unwrap();
        assert!(nur_einer.x > 0 && nur_einer.hoehe <= 1040);
    }

    #[test]
    fn danach_wo_es_lag_in_der_skalierung_dort() {
        let p = platz(Some(&lage(2000, 100)), &[LINKS, RECHTS], 0).unwrap();
        assert_eq!(p, Flaeche { x: 2000, y: 100, breite: 1600, hoehe: 2000, skala: 2.0 });
        // Ein Stück über den Rand hinaus ist gewollt, links oben darf es auch negativ liegen.
        assert_eq!(platz(Some(&lage(-300, 5)), &[LINKS], 0).unwrap().x, -300);
    }

    #[test]
    fn ohne_den_zweiten_bildschirm_auf_dem_ersten() {
        let p = platz(Some(&lage(2000, 100)), &[LINKS], 0).unwrap();
        assert_eq!(p, Flaeche { x: 560, y: 20, breite: 800, hoehe: 1000, skala: 1.0 });
        for (x, y) in [(1900, 100), (100, 1035), (100, -900)] {
            let p = platz(Some(&lage(x, y)), &[LINKS], 0).unwrap();
            assert!(p.x >= 0 && p.x + p.breite <= 1920 && p.y >= 0, "{x} {y} {p:?}");
        }
        assert_eq!(platz(None, &[], 0), None);
    }
}
