#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod anleitung;
mod claude;
mod dateien;
mod einstellungen;
mod git;
mod herunterladen;
mod historie;
mod instanz;
mod kompilieren;
mod layout;
mod pdf;
mod privat;
mod sprache;
mod uebersicht;
mod vorlagen;
mod word;
mod zeichnen;
mod zuschneiden;

use tauri::Manager;

fn main() {
    let mut app = tauri::Builder::default();
    // „Neues Fenster“ startet Texwell noch einmal. Sonst holt ein zweiter Start das erste Fenster nach vorn.
    if !std::env::args().any(|a| a == instanz::NEU) {
        app = app.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(fenster) = app.get_webview_window("main") {
                let _ = fenster.unminimize();
                let _ = fenster.set_focus();
            }
        }));
    }
    app
        .plugin(tauri_plugin_dialog::init())
        .manage(dateien::befehle::Offen::default())
        .manage(einstellungen::Sperre::default())
        .manage(sprache::Pruefer::default())
        .manage(historie::Werkbank::default())
        .manage(git::Schreibtisch::default())
        .manage(word::Import::default())
        .manage(claude::chat::Chat::default())
        .manage(privat::Tresor::default())
        .manage(privat::Nebenwerkstatt::default())
        .manage(kompilieren::Werkstatt::default())
        .manage(kompilieren::befehle::Einrichtung::default())
        .manage(layout::Pult::default())
        .manage(layout::Entwerfer::default())
        .manage(pdf::Pdffenster::default())
        .on_window_event(|fenster, e| {
            if fenster.label() == "main" && matches!(e, tauri::WindowEvent::Destroyed) {
                pdf::mit_beenden(fenster.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            dateien::befehle::projekt_oeffnen,
            dateien::befehle::projekt_schliessen,
            dateien::befehle::baum_lesen,
            dateien::befehle::datei_lesen,
            dateien::befehle::datei_roh,
            dateien::befehle::texte_lesen,
            dateien::befehle::fingerabdruck_lesen,
            dateien::befehle::datei_stand,
            dateien::befehle::datei_schreiben,
            dateien::befehle::datei_anlegen,
            dateien::befehle::datei_duplizieren,
            dateien::befehle::ordner_anlegen,
            dateien::befehle::umbenennen,
            dateien::befehle::in_papierkorb,
            dateien::befehle::entwurf_sichern,
            dateien::befehle::entwurf_lesen,
            dateien::befehle::entwurf_loeschen,
            sprache::sprache_da,
            sprache::sprache_einrichten,
            sprache::sprache_starten,
            sprache::sprache_senden,
            sprache::sprache_beenden,
            sprache::windows_buch::sprache_unbekannt,
            einstellungen::sprache_merken,
            historie::historie_lesen,
            historie::historie_sichern,
            historie::historie_benennen,
            historie::historie_vergleich,
            historie::historie_roh,
            historie::historie_zurueck,
            historie::historie_dateien_zurueck,
            instanz::neues_fenster,
            einstellungen::einstellungen_lesen,
            einstellungen::akzent_merken,
            einstellungen::autosave_merken,
            einstellungen::arbeitsordner_lesen,
            einstellungen::arbeitsordner_merken,
            einstellungen::projekt_merken,
            einstellungen::projekt_vergessen,
            einstellungen::layout_merken,
            einstellungen::thema_merken,
            einstellungen::zoom_merken,
            einstellungen::formatier_hinweis_merken,
            einstellungen::claude_fenster_merken,
            einstellungen::projekt_einstellen,
            kompilieren::befehle::tex_ort,
            kompilieren::befehle::tex_einrichten,
            kompilieren::befehle::kompilieren,
            kompilieren::befehle::kompilieren_abbrechen,
            kompilieren::befehle::pdf_lesen,
            kompilieren::befehle::pdf_exportieren,
            kompilieren::befehle::pdf_uebernehmen,
            kompilieren::befehle::zum_pdf,
            kompilieren::befehle::zum_text,
            claude::chat::claude_chat_starten,
            claude::chat::claude_chat_senden,
            claude::chat::claude_chat_beenden,
            claude::claude_anmelden,
            privat::privat_ansehen,
            privat::privat_merken,
            privat::privat_stellen,
            privat::privat_holen,
            privat::privat_setzen,
            privat::privat_loeschen,
            vorlagen::vorlagen_lesen,
            vorlagen::vorlage_speichern,
            vorlagen::vorlage_importieren,
            vorlagen::vorlage_loeschen,
            vorlagen::projekt_anlegen,
            vorlagen::projekt_importieren,
            vorlagen::projekt_exportieren,
            layout::layout_vorschau,
            layout::layout_pdf,
            layout::layout_lesen,
            layout::layout_quelle_lesen,
            layout::layout_speichern,
            layout::layout_entwerfen,
            layout::layout_entwerfen_abbrechen,
            layout::projektname_pruefen,
            layout::projekt_aus_dateien,
            uebersicht::ueberblick_lesen,
            uebersicht::ueberblick_pdf,
            word::word_bereit,
            word::word_importieren,
            word::word_abbrechen,
            git::git_lesen,
            git::git_einrichten,
            git::git_verbinden,
            git::git_person,
            git::git_commit,
            git::git_push,
            git::git_pull,
            git::git_zuruecknehmen,
            git::git_fassung,
            git::git_loesen,
            git::git_im_browser,
            pdf::pdf_fenster_oeffnen,
            pdf::pdf_fenster_schliessen,
            pdf::pdf_fenster_merken,
            pdf::pdf_fenster_zeigen,
            zeichnen::pdf_zerlegen,
            zeichnen::zeichnung_als_pdf,
            zuschneiden::pdf_beschneiden,
            zuschneiden::bild_schreiben,
        ])
        .run(tauri::generate_context!())
        .expect("Texwell konnte nicht starten");
}
