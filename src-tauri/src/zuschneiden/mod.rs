//! Seiten eines PDFs weglassen, zuschneiden oder ersetzen. Alles andere darin bleibt, wie es ist.
//! Bilder schneidet die Oberfläche selbst zu und gibt sie nur zum Speichern her.

use crate::{
    claude::chat::entschluesseln,
    dateien::{Ergebnis, Gespeichert, aufloesen, ausgabe_ort, befehle::Offen, bytes_speichern, fehler},
};
use lopdf::{Dictionary, Document, Object, ObjectId};
use std::{collections::BTreeMap, fs};
use tauri::{
    State,
    ipc::{InvokeBody, Request},
};

/// Links, oben, rechts, unten als Anteil der Seite, so wie sie zu sehen ist.
pub type Rahmen = [f64; 4];

fn laden(pdf: &[u8]) -> Ergebnis<Document> {
    let d = Document::load_mem(pdf).map_err(|e| fehler("Dieses PDF lässt sich nicht bearbeiten", e))?;
    if d.is_encrypted() || d.was_encrypted() {
        return Err("Dieses PDF ist geschützt und lässt sich nicht bearbeiten.".into());
    }
    Ok(d)
}

fn sichern(mut d: Document) -> Ergebnis<Vec<u8>> {
    d.prune_objects();
    let mut aus = Vec::new();
    d.save_modern(&mut aus).map_err(|e| fehler("Das PDF ließ sich nicht schreiben", e))?;
    Ok(aus)
}

/// Eigenschaft einer Seite. Fehlt sie dort, gilt die der übergeordneten Ebene.
fn geerbt(d: &Document, seite: ObjectId, name: &[u8]) -> Option<Object> {
    let mut hier = seite;
    for _ in 0..64 {
        let ebene = d.get_dictionary(hier).ok()?;
        if let Ok(o) = ebene.get(name) {
            return d.dereference(o).ok().map(|(_, o)| o.clone());
        }
        hier = ebene.get(b"Parent").and_then(Object::as_reference).ok()?;
    }
    None
}

/// Kasten als x0, y0, x1, y1 mit x0 < x1 und y0 < y1.
fn kasten(d: &Document, seite: ObjectId, name: &[u8]) -> Option<[f64; 4]> {
    let o = geerbt(d, seite, name)?;
    let z: Vec<f64> = o.as_array().ok()?.iter().filter_map(|z| d.dereference(z).ok()?.1.as_float().ok()).map(f64::from).collect();
    let &[a, b, c, e] = z.as_slice() else { return None };
    Some([a.min(c), b.min(e), a.max(c), b.max(e)])
}

/// Der sichtbare Teil einer Seite, wie ihn auch PDF.js zeigt.
fn sichtbar(d: &Document, seite: ObjectId) -> [f64; 4] {
    let ganz = kasten(d, seite, b"MediaBox").unwrap_or([0.0, 0.0, 612.0, 792.0]);
    let Some(k) = kasten(d, seite, b"CropBox") else { return ganz };
    let s = [k[0].max(ganz[0]), k[1].max(ganz[1]), k[2].min(ganz[2]), k[3].min(ganz[3])];
    if s[0] < s[2] && s[1] < s[3] { s } else { ganz }
}

fn kasten_setzen(d: &mut Document, seite: ObjectId, k: [f64; 4]) -> Ergebnis<()> {
    let s = d.get_dictionary_mut(seite).map_err(|e| fehler("Die Seite ist beschädigt", e))?;
    let wert = Object::Array(k.iter().map(|z| Object::Real(*z)).collect());
    s.set("MediaBox", wert.clone());
    s.set("CropBox", wert);
    for alt in [b"TrimBox".as_slice(), b"BleedBox", b"ArtBox"] {
        s.remove(alt);
    }
    Ok(())
}

/// Links und Lesezeichen auf Seiten, die wegfallen, führen danach nirgendwohin, statt kaputt zu sein.
fn ziele_entfernen(d: &mut Document, fort: &[ObjectId]) {
    let dorthin = |s: &Dictionary, name: &[u8]| {
        s.get(name).and_then(Object::as_array).is_ok_and(|z| z.first().and_then(|z| z.as_reference().ok()).is_some_and(|z| fort.contains(&z)))
    };
    d.traverse_objects(|o| {
        let Ok(s) = o.as_dict_mut() else { return };
        for name in [b"Dest".as_slice(), b"OpenAction"] {
            if dorthin(s, name) {
                s.remove(name);
            }
        }
        if dorthin(s, b"D") {
            // Eine Aktion braucht ein Ziel. Ein Name, den es nicht gibt, tut nichts.
            if s.has(b"S") { s.set("D", Object::string_literal("weggelassen")) } else { s.remove(b"D"); }
        }
    });
}

/// Lässt Seiten weg und schneidet andere zu. Die Nummern gelten für das Original und beginnen bei 1.
pub fn beschneiden(pdf: &[u8], weg: &[u32], rahmen: &BTreeMap<u32, Rahmen>) -> Ergebnis<Vec<u8>> {
    let mut d = laden(pdf)?;
    let seiten = d.get_pages();
    if seiten.keys().all(|n| weg.contains(n)) {
        return Err("Mindestens eine Seite muss bleiben.".into());
    }
    for (nr, &[l, o, r, u]) in rahmen {
        let &id = seiten.get(nr).ok_or("Diese Seite gibt es im PDF nicht mehr.")?;
        if !(0.0 <= l && l < r && r <= 1.0 && 0.0 <= o && o < u && u <= 1.0) {
            return Err("Der Ausschnitt ist leer.".into());
        }
        let [x0, y0, x1, y1] = sichtbar(&d, id);
        let (b, h) = (x1 - x0, y1 - y0);
        let drehung = geerbt(&d, id, b"Rotate").and_then(|o| o.as_i64().ok()).unwrap_or(0).rem_euclid(360);
        // Der Rahmen gilt für die gedrehte Seite, die Kästen im PDF für die ungedrehte.
        let neu = match drehung {
            90 => [x0 + o * b, y0 + l * h, x0 + u * b, y0 + r * h],
            180 => [x1 - r * b, y0 + o * h, x1 - l * b, y0 + u * h],
            270 => [x1 - u * b, y1 - r * h, x1 - o * b, y1 - l * h],
            _ => [x0 + l * b, y1 - u * h, x0 + r * b, y1 - o * h],
        };
        kasten_setzen(&mut d, id, neu)?;
    }
    let fort: Vec<ObjectId> = weg.iter().filter_map(|n| seiten.get(n).copied()).collect();
    ziele_entfernen(&mut d, &fort);
    d.delete_pages(weg);
    sichern(d)
}

/// Setzt die erste Seite von `neu` an die Stelle von Seite `nr`. Verweise auf die Seite gelten weiter.
pub fn seite_ersetzen(pdf: &[u8], nr: u32, neu: &[u8]) -> Ergebnis<Vec<u8>> {
    let mut d = laden(pdf)?;
    let mut n = laden(neu)?;
    let &ziel = d.get_pages().get(&nr).ok_or("Diese Seite gibt es im PDF nicht mehr.")?;
    n.renumber_objects_with(d.max_id + 1);
    let quelle = *n.get_pages().values().next().ok_or("Die neue Seite ist leer.")?;
    let mut seite = n.get_dictionary(quelle).map_err(|e| fehler("Die neue Seite ist beschädigt", e))?.clone();
    if let Some(r) = geerbt(&n, quelle, b"Resources") {
        seite.set("Resources", r);
    }
    let mitte = sichtbar(&n, quelle);
    let eltern = d.get_dictionary(ziel).and_then(|s| s.get(b"Parent")).map_err(|e| fehler("Die Seite ist beschädigt", e))?.clone();
    seite.set("Parent", eltern);
    seite.set("Rotate", 0);
    for alt in [b"StructParents".as_slice(), b"Tabs", b"Annots"] {
        seite.remove(alt);
    }
    d.max_id = n.max_id;
    d.objects.append(&mut n.objects);
    d.objects.remove(&quelle);
    d.objects.insert(ziel, Object::Dictionary(seite));
    kasten_setzen(&mut d, ziel, mitte)?;
    sichern(d)
}

/// `pfad` ist das Ziel: im Projekt oder ein im Dialog gewählter Ort. `erwartet` wie bei `dateien::speichern`.
#[tauri::command(async)]
pub fn pdf_beschneiden(offen: State<Offen>, projekt: String, quelle: String, pfad: String, weg: Vec<u32>, rahmen: BTreeMap<u32, Rahmen>, erwartet: Option<String>) -> Ergebnis<Gespeichert> {
    let wurzel = offen.projekt(&projekt)?;
    let pdf = fs::read(aufloesen(&wurzel, &quelle)?).map_err(|e| fehler("Das PDF ist nicht lesbar", e))?;
    bytes_speichern(&ausgabe_ort(&wurzel, &pfad)?, &beschneiden(&pdf, &weg, &rahmen)?, erwartet.as_deref())
}

/// Speichert ein zugeschnittenes Bild. Die Bytes kommen roh, der Rest steht im Kopf der Anfrage.
#[tauri::command(async)]
pub fn bild_schreiben(offen: State<Offen>, anfrage: Request) -> Ergebnis<Gespeichert> {
    let InvokeBody::Raw(bytes) = anfrage.body() else { return Err("Das Bild ist leer.".into()) };
    let kopf = |name: &str| anfrage.headers().get(name).and_then(|n| n.to_str().ok()).map(entschluesseln);
    let ziel = aufloesen(&offen.projekt(&kopf("projekt").unwrap_or_default())?, &kopf("pfad").unwrap_or_default())?;
    bytes_speichern(&ziel, bytes, kopf("erwartet").as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{Stream, dictionary};

    /// Seiten 200 × 100 pt, alles Gemeinsame steht eine Ebene höher. Auf jeder steht ihre Nummer als Farbe.
    fn probe(seiten: u32, drehung: i64) -> Vec<u8> {
        let mut d = Document::with_version("1.4");
        let baum = d.new_object_id();
        let kinder: Vec<Object> = (1..=seiten)
            .map(|n| {
                let inhalt = d.add_object(Stream::new(dictionary! {}, format!("0.{n} g 0 0 200 100 re f").into_bytes()));
                d.add_object(dictionary! { "Type" => "Page", "Parent" => baum, "Contents" => inhalt }).into()
            })
            .collect();
        let ziel = kinder[seiten as usize - 1].clone();
        // Jede Seite hat zwei Links auf die erste.
        for k in &kinder {
            let zur_ersten = || Object::from(vec![kinder[0].clone(), "Fit".into()]);
            let links = vec![dictionary! { "Subtype" => "Link", "Dest" => zur_ersten() }.into(), dictionary! { "Subtype" => "Link", "A" => dictionary! { "S" => "GoTo", "D" => zur_ersten() } }.into()];
            d.get_dictionary_mut(k.as_reference().unwrap()).unwrap().set("Annots", Object::Array(links));
        }
        d.objects.insert(baum, dictionary! { "Type" => "Pages", "Count" => seiten, "Kids" => kinder, "MediaBox" => vec![0.into(), 0.into(), 200.into(), 100.into()], "Rotate" => drehung, "Resources" => dictionary! {} }.into());
        let katalog = d.add_object(dictionary! { "Type" => "Catalog", "Pages" => baum, "OpenAction" => vec![ziel, "Fit".into()] });
        d.trailer.set("Root", katalog);
        let mut aus = Vec::new();
        d.save_to(&mut aus).unwrap();
        aus
    }

    fn lesen(pdf: &[u8]) -> Vec<([f64; 4], String)> {
        let d = Document::load_mem(pdf).unwrap();
        d.page_iter().map(|id| (sichtbar(&d, id).map(|z| (z * 100.0).round() / 100.0), String::from_utf8(d.get_page_content(id)).unwrap()[..5].to_owned())).collect()
    }

    #[test]
    fn laesst_seiten_weg_und_schneidet_zu() {
        let neu = beschneiden(&probe(4, 0), &[1, 3], &BTreeMap::from([(2, [0.1, 0.2, 0.6, 0.5])])).unwrap();
        assert_eq!(lesen(&neu), [([20.0, 50.0, 120.0, 80.0], "0.2 g".into()), ([0.0, 0.0, 200.0, 100.0], "0.4 g".into())]);
        let d = Document::load_mem(&neu).unwrap();
        for seite in d.page_iter() {
            let links = d.get_dictionary(seite).unwrap().get(b"Annots").unwrap().as_array().unwrap();
            assert!(!links[0].as_dict().unwrap().has(b"Dest"), "Links auf Seite 1 führen nirgendwohin");
            assert!(links[1].as_dict().unwrap().get(b"A").unwrap().as_dict().unwrap().get(b"D").unwrap().as_str().is_ok());
        }
        // Ein zweiter Schnitt geht vom schon zugeschnittenen Blatt aus.
        let noch = beschneiden(&neu, &[2], &BTreeMap::from([(1, [0.5, 0.0, 1.0, 1.0])])).unwrap();
        assert_eq!(lesen(&noch), [([70.0, 50.0, 120.0, 80.0], "0.2 g".into())]);
        assert!(!noch.windows(5).any(|w| w == b"0.4 g"), "Weggelassenes ist auch nicht mehr in der Datei");
        assert!(beschneiden(&neu, &[1, 2], &BTreeMap::new()).is_err());
        assert!(beschneiden(&neu, &[], &BTreeMap::from([(1, [0.5, 0.0, 0.5, 1.0])])).is_err());
    }

    #[test]
    fn schneidet_gedrehte_seiten_richtig() {
        // Oben links ein Zehntel der Breite und ein Fünftel der Höhe, so wie die Seite zu sehen ist.
        for (drehung, soll) in [(90, [0.0, 0.0, 40.0, 10.0]), (180, [180.0, 0.0, 200.0, 20.0]), (270, [160.0, 90.0, 200.0, 100.0]), (-90, [160.0, 90.0, 200.0, 100.0])] {
            let neu = beschneiden(&probe(1, drehung), &[], &BTreeMap::from([(1, [0.0, 0.0, 0.1, 0.2])])).unwrap();
            assert_eq!(lesen(&neu)[0].0, soll, "{drehung}");
        }
    }

    #[test]
    fn ersetzt_nur_eine_seite() {
        let neu = seite_ersetzen(&probe(3, 90), 2, &probe(1, 0)).unwrap();
        assert_eq!(lesen(&neu).into_iter().map(|s| s.1).collect::<Vec<_>>(), ["0.1 g", "0.1 g", "0.3 g"]);
        let d = Document::load_mem(&neu).unwrap();
        let drehung = |n: u32| geerbt(&d, d.get_pages()[&n], b"Rotate").unwrap().as_i64().unwrap();
        assert_eq!((drehung(1), drehung(2), drehung(3)), (90, 0, 90));
        assert!(seite_ersetzen(&neu, 9, &probe(1, 0)).is_err());
    }
}
