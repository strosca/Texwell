//! Zeichnungen: eine PDF-Seite in ein bearbeitbares SVG zerlegen und ein SVG als Vektor-PDF speichern.
//! Bearbeitet wird in der Oberfläche, hier geht es nur um die Umwandlung.

use crate::{
    zuschneiden::{Rahmen, beschneiden, seite_ersetzen},
    dateien::{Ergebnis, Gespeichert, aufloesen, ausgabe_ort, befehle::Offen, bytes_speichern, fehler},
    kompilieren::texlive,
};
use std::{fs, path::Path, time::Duration};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, webview::PageLoadEvent};

/// Zerlegt eine Seite in Formen. Das Programm dafür gehört zu TeX Live.
fn zerlegen(tex: &texlive::Tex, pdf: &[u8], seite: u32) -> Ergebnis<String> {
    let nicht = |e: &dyn std::fmt::Display| fehler("Das PDF ließ sich nicht zerlegen", e);
    // Eigener Ordner und einfache Namen: pdftocairo kommt mit Umlauten im Pfad nicht sicher zurecht.
    let werkbank = std::env::temp_dir().join(format!("texwell-pdf-{}-{seite}", std::process::id()));
    fs::create_dir_all(&werkbank).map_err(|e| nicht(&e))?;
    let ergebnis = (|| {
        fs::write(werkbank.join("ein.pdf"), pdf).map_err(|e| nicht(&e))?;
        let nr = seite.to_string();
        let mut befehl = tex.befehl("pdftocairo.exe");
        // Ohne diese Angaben verkleinert pdftocairo den Inhalt, wenn die Seite kein glattes Maß hat.
        befehl.args(["-svg", "-noshrink", "-nocenter", "-f", &nr, "-l", &nr, "ein.pdf", "aus.svg"]).current_dir(&werkbank);
        let e = crate::kompilieren::prozess::ausfuehren(&mut befehl, Some(&Default::default()), Duration::from_secs(60), |_| {}).map_err(|e| nicht(&e))?;
        if !e.ok {
            return Err(nicht(&e.ausgabe.trim()));
        }
        fs::read_to_string(werkbank.join("aus.svg")).map_err(|e| nicht(&e))
    })();
    let _ = fs::remove_dir_all(&werkbank);
    ergebnis
}

/// Mit `rahmen` nur dieser Ausschnitt der Seite.
#[tauri::command(async)]
pub fn pdf_zerlegen(app: AppHandle, offen: State<Offen>, projekt: String, pfad: String, seite: u32, rahmen: Option<Rahmen>) -> Ergebnis<String> {
    let mut pdf = fs::read(aufloesen(&offen.projekt(&projekt)?, &pfad)?).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?;
    if let Some(r) = rahmen {
        pdf = beschneiden(&pdf, &[], &[(seite, r)].into())?;
    }
    let tex = texlive::finden().ok_or("Dafür braucht Texwell LaTeX. Richte es im Reiter „PDF“ ein.")?;
    if !tex.programm("pdftocairo.exe").is_file() {
        texlive::nachladen(&tex, "wintools", &|f| {
            let _ = app.emit("kompilieren-stand", f);
        })?;
    }
    zerlegen(&tex, &pdf, seite)
}

/// WebView2 rundet die Seite auf ganze Bildpunkte. Hier bekommt sie ihr genaues Maß.
/// Alle Verweise im PDF sind Abstände vom Dateianfang und verschieben sich dabei mit.
fn seite_zuschneiden(pdf: &[u8], breite: f64, hoehe: f64) -> Option<Vec<u8>> {
    let finden = |was: &[u8], ab: usize| pdf[ab..].windows(was.len()).position(|w| w == was).map(|p| p + ab);
    let von = finden(b"/MediaBox [", 0)?;
    let bis = finden(b"]", von)? + 1;
    if finden(b"/MediaBox [", bis).is_some() {
        return None; // mehr als eine Seite
    }
    let alt = std::str::from_utf8(&pdf[von + 11..bis - 1]).ok()?;
    let oben: f64 = alt.split_whitespace().nth(3)?.parse().ok()?;
    let neu = format!("/MediaBox [0 {:.4} {breite:.4} {oben:.4}]", oben - hoehe);
    let mehr = neu.len() as i64 - (bis - von) as i64;

    let start = pdf.windows(9).rposition(|w| w == b"startxref")?;
    let tabelle: usize = std::str::from_utf8(&pdf[start + 9..]).ok()?.split_whitespace().next()?.parse().ok()?;
    let verschoben = |ort: usize| if ort > von { (ort as i64 + mehr) as usize } else { ort };
    let mut verweise = std::str::from_utf8(pdf.get(tabelle..start)?).ok()?.to_owned();
    if !verweise.starts_with("xref") {
        return None;
    }
    // Jede Zeile der Tabelle ist genau 20 Zeichen lang: „0000000123 00000 n“.
    let zeilen: Vec<String> = verweise
        .split_inclusive('\n')
        .map(|z| match (z.len() >= 18 && z.trim_end().ends_with(" n"), z.get(..10).and_then(|o| o.parse::<usize>().ok())) {
            (true, Some(ort)) => format!("{:010}{}", verschoben(ort), &z[10..]),
            _ => z.to_owned(),
        })
        .collect();
    verweise = zeilen.concat();
    let mut aus = pdf[..von].to_vec();
    aus.extend_from_slice(neu.as_bytes());
    aus.extend_from_slice(&pdf[bis..tabelle]);
    aus.extend_from_slice(verweise.as_bytes());
    aus.extend_from_slice(format!("startxref\n{}\n%%EOF\n", verschoben(tabelle)).as_bytes());
    Some(aus)
}

/// Druckt das SVG in einem unsichtbaren Fenster als PDF. `breite` und `hoehe` in Punkt (1/72 Zoll).
#[cfg(windows)]
fn drucken(app: &AppHandle, svg: &str, breite: f64, hoehe: f64, ziel: &Path) -> Ergebnis<()> {
    use std::sync::mpsc;
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, PrintToPdfCompletedHandler};
    use windows_core::{HSTRING, Interface};

    const NAME: &str = "druck";
    if let Some(alt) = app.get_webview_window(NAME) {
        let _ = alt.destroy();
        return Err("Es wird gerade schon ein PDF gespeichert. Versuche es gleich noch mal.".into());
    }
    let inhalt = serde_json::to_string(svg).map_err(|e| fehler("PDF", e))?;
    // Das Fenster darf Texwell nicht steuern: Seine Rechte gelten nur für „main“.
    let skript = format!("addEventListener('DOMContentLoaded', () => {{ if (location.pathname.endsWith('druck.html')) {{ document.body.innerHTML = {inhalt}; for (const e of [document.documentElement, document.body]) {{ e.style.margin = '0'; e.style.overflow = 'hidden' }} document.querySelector('svg').style.display = 'block' }} }})");
    let (geladen, laden) = mpsc::channel();
    let fenster = WebviewWindowBuilder::new(app, NAME, WebviewUrl::App("druck.html".into()))
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .inner_size(400.0, 300.0)
        .initialization_script(skript)
        .on_page_load(move |_, p| {
            if p.event() == PageLoadEvent::Finished {
                let _ = geladen.send(());
            }
        })
        .build()
        .map_err(|e| fehler("Das PDF ließ sich nicht erzeugen", e))?;
    let ergebnis = laden.recv_timeout(Duration::from_secs(20)).map_err(|_| "Das PDF ließ sich nicht erzeugen.".to_string()).and_then(|_| {
        if svg.contains("<image") {
            std::thread::sleep(Duration::from_millis(400)); // eingebettete Bilder brauchen einen Moment
        }
        let (fertig, warten) = mpsc::channel::<Result<(), String>>();
        let ziel = ziel.to_string_lossy().into_owned();
        let meldung = fertig.clone();
        fenster
            .with_webview(move |w| {
                let start = || -> windows_core::Result<()> {
                    unsafe {
                        let umgebung: ICoreWebView2Environment6 = w.environment().cast()?;
                        let seite: ICoreWebView2_7 = w.controller().CoreWebView2()?.cast()?;
                        let wie = umgebung.CreatePrintSettings()?;
                        // Mindestens ein Bildpunkt mehr, damit nichts auf eine zweite Seite rutscht. Gedruckt wird
                        // mit 300 dpi: Nur Vielfache von 8 Bildpunkten passen genau, sonst verschiebt sich der Inhalt etwas.
                        let zoll = |pt: f64| (((pt * 96.0 / 72.0).ceil() + 1.0) / 8.0).ceil() * 8.0 / 96.0;
                        wie.SetPageWidth(zoll(breite))?;
                        wie.SetPageHeight(zoll(hoehe))?;
                        wie.SetMarginTop(0.0)?;
                        wie.SetMarginBottom(0.0)?;
                        wie.SetMarginLeft(0.0)?;
                        wie.SetMarginRight(0.0)?;
                        wie.SetShouldPrintBackgrounds(true)?;
                        wie.SetShouldPrintHeaderAndFooter(false)?;
                        let rueck = PrintToPdfCompletedHandler::create(Box::new(move |status, ok| {
                            let _ = fertig.send(match status {
                                Ok(()) if ok => Ok(()),
                                Ok(()) => Err("WebView2 hat das PDF nicht geschrieben.".into()),
                                Err(e) => Err(e.to_string()),
                            });
                            Ok(())
                        }));
                        seite.PrintToPdf(&HSTRING::from(ziel.as_str()), &wie, &rueck)
                    }
                };
                if let Err(e) = start() {
                    let _ = meldung.send(Err(e.to_string()));
                }
            })
            .map_err(|e| fehler("Das PDF ließ sich nicht erzeugen", e))?;
        warten
            .recv_timeout(Duration::from_secs(60))
            .unwrap_or_else(|_| Err("Es hat zu lange gedauert.".into()))
            .map_err(|e| fehler("Das PDF ließ sich nicht erzeugen", e))
    });
    let _ = fenster.destroy();
    ergebnis
}

#[cfg(not(windows))]
fn drucken(_: &AppHandle, _: &str, _: f64, _: f64, _: &Path) -> Ergebnis<()> {
    Err("Das geht nur unter Windows.".into())
}

/// Speichert die Zeichnung als PDF. Mit `seite` tritt sie an deren Stelle in `quelle`, der Rest bleibt.
/// `pfad` ist das Ziel: im Projekt oder ein im Dialog gewählter Ort. `erwartet` wie bei `dateien::speichern`.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn zeichnung_als_pdf(app: AppHandle, offen: State<Offen>, projekt: String, pfad: String, svg: String, breite: f64, hoehe: f64, quelle: String, seite: Option<u32>, erwartet: Option<String>) -> Ergebnis<Gespeichert> {
    let wurzel = offen.projekt(&projekt)?;
    let ziel = ausgabe_ort(&wurzel, &pfad)?;
    // PDF erlaubt höchstens 200 Zoll. Darunter fängt WebView2 bei winzigen Seiten an zu runden.
    if !(breite > 0.0 && hoehe > 0.0 && breite <= 14400.0 && hoehe <= 14400.0) {
        return Err("Die Zeichnung ist für ein PDF zu groß oder leer.".into());
    }
    let roh = std::env::temp_dir().join(format!("texwell-druck-{}.pdf", std::process::id()));
    let ergebnis = drucken(&app, &svg, breite, hoehe, &roh).and_then(|_| {
        let pdf = fs::read(&roh).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?;
        let mut genau = seite_zuschneiden(&pdf, breite, hoehe).ok_or("Das PDF ließ sich nicht auf die Größe der Zeichnung zuschneiden.")?;
        if let Some(nr) = seite {
            let ganz = fs::read(aufloesen(&wurzel, &quelle)?).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?;
            genau = seite_ersetzen(&ganz, nr, &genau)?;
        }
        bytes_speichern(&ziel, &genau, erwartet.as_deref())
    });
    let _ = fs::remove_file(&roh);
    ergebnis
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Winziges PDF wie von WebView2: einfache Verweistabelle, Seite links oben zu groß.
    fn probe() -> Vec<u8> {
        let teile = ["<</Type /Catalog /Pages 2 0 R>>", "<</Type /Pages /Count 1 /Kids [3 0 R]>>", "<</Type /Page /Parent 2 0 R /MediaBox [0 0 285 30] /Contents 4 0 R>>", "<</Length 30>> stream\n1 0 0 rg 0 1.65 283.46 28.35 re f\nendstream"];
        let mut aus = String::from("%PDF-1.4\n");
        let mut orte = vec![];
        for (i, t) in teile.iter().enumerate() {
            orte.push(aus.len());
            aus += &format!("{} 0 obj\n{t}\nendobj\n", i + 1);
        }
        let xref = aus.len();
        aus += "xref\n0 5\n0000000000 65535 f \n";
        for o in orte {
            aus += &format!("{o:010} 00000 n \n");
        }
        aus += &format!("trailer\n<</Size 5 /Root 1 0 R>>\nstartxref\n{xref}\n%%EOF\n");
        aus.into_bytes()
    }

    #[test]
    fn zuschneiden_haelt_verweise_richtig() {
        let pdf = String::from_utf8(seite_zuschneiden(&probe(), 283.4646, 28.3465).unwrap()).unwrap();
        assert!(pdf.contains("/MediaBox [0 1.6535 283.4646 30.0000]"), "{pdf}");
        let xref: usize = pdf.rsplit_once("startxref\n").unwrap().1.lines().next().unwrap().parse().unwrap();
        assert!(pdf[xref..].starts_with("xref"));
        for (i, z) in pdf[xref..].lines().skip(3).take(4).enumerate() {
            let ort: usize = z[..10].parse().unwrap();
            assert!(pdf[ort..].starts_with(&format!("{} 0 obj", i + 1)), "{z}");
        }
        assert!(seite_zuschneiden(b"kein PDF", 1.0, 1.0).is_none());
    }

    #[test]
    fn pdf_wird_zu_formen() {
        let Some(tex) = texlive::finden().filter(|t| t.programm("pdftocairo.exe").is_file()) else { return };
        let svg = zerlegen(&tex, &probe(), 1).unwrap();
        assert!(svg.contains("<svg") && svg.contains("<path"), "{svg}");
        assert!(zerlegen(&tex, &probe(), 7).is_err());
        // Auch bei krummer Seitengröße behält der Inhalt Maß und Platz.
        let krumm = seite_zuschneiden(&probe(), 283.4646, 28.3465).unwrap();
        let svg = zerlegen(&tex, &krumm, 1).unwrap();
        assert!(svg.contains("L 283.46") && svg.contains("viewBox=\"0 0 283.46"), "{svg}");
        // Ein Ausschnitt ist so groß wie der Rahmen, auch als Seite zwischen anderen.
        let teil = beschneiden(&krumm, &[], &[(1, [0.0, 0.0, 0.5, 1.0])].into()).unwrap();
        assert!(zerlegen(&tex, &teil, 1).unwrap().contains("viewBox=\"0 0 141.73"));
        let ganz = seite_ersetzen(&probe(), 1, &teil).unwrap();
        assert!(zerlegen(&tex, &ganz, 1).unwrap().contains("viewBox=\"0 0 141.73"));
    }
}
