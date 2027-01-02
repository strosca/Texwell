//! Leere Bilder und PDFs in der Größe des Originals. In der Kopie stehen sie für alles, was der Nutzer nicht
//! freigegeben hat. So lässt sich das Dokument trotzdem setzen.

use flate2::{Compression, write::ZlibEncoder};
use std::io::Write;

/// `None`, wenn LaTeX mit dieser Art von Datei nichts anfängt. Dann fehlt sie in der Kopie einfach.
pub fn fuer(endung: &str, original: &[u8]) -> Option<Vec<u8>> {
    match endung {
        "png" => Some(png(original)),
        "jpg" | "jpeg" => Some(jpeg(original)),
        "pdf" => Some(pdf(original)),
        "eps" => Some(eps(original)),
        "svg" => Some(svg(original)),
        _ => None,
    }
}

fn zahl(b: &[u8]) -> u32 {
    b.iter().fold(0, |z, b| z << 8 | u32::from(*b))
}

fn png(b: &[u8]) -> Vec<u8> {
    let gueltig = b.len() > 33 && b.starts_with(b"\x89PNG");
    let (breite, hoehe) = if gueltig { (zahl(&b[16..20]), zahl(&b[20..24])) } else { (400, 300) };
    let (breite, hoehe) = (breite.clamp(1, 30_000), hoehe.clamp(1, 30_000));
    let mut aus = b"\x89PNG\r\n\x1a\n".to_vec();
    let mut stueck = |art: &[u8; 4], inhalt: &[u8]| {
        aus.extend((inhalt.len() as u32).to_be_bytes());
        let mut pruef = flate2::Crc::new();
        pruef.update(art);
        pruef.update(inhalt);
        aus.extend(art);
        aus.extend(inhalt);
        aus.extend(pruef.sum().to_be_bytes());
    };
    let mut kopf = [breite.to_be_bytes(), hoehe.to_be_bytes()].concat();
    // Ein Bit je Punkt, Farbe aus der Palette.
    kopf.extend([1, 3, 0, 0, 0]);
    stueck(b"IHDR", &kopf);
    stueck(b"PLTE", &[0xd8, 0xd8, 0xd8]);
    // Die Auflösung bestimmt in LaTeX die Größe.
    if let Some(i) = b.windows(4).take(4096).position(|w| w == b"pHYs").filter(|i| i + 13 <= b.len()) {
        stueck(b"pHYs", &b[i + 4..i + 13]);
    }
    let zeile = vec![0u8; 1 + breite.div_ceil(8) as usize];
    let mut packer = ZlibEncoder::new(Vec::new(), Compression::fast());
    for _ in 0..hoehe {
        let _ = packer.write_all(&zeile);
    }
    stueck(b"IDAT", &packer.finish().unwrap_or_default());
    stueck(b"IEND", &[]);
    aus
}

fn jpeg(b: &[u8]) -> Vec<u8> {
    let (mut breite, mut hoehe, mut dichte) = (400u16, 300u16, [0u8, 0, 1, 0, 1]);
    let mut i = 2;
    while i + 9 < b.len() && b[i] == 0xff {
        let (art, laenge) = (b[i + 1], zahl(&b[i + 2..i + 4]) as usize);
        if art == 0xe0 && b[i + 4..].starts_with(b"JFIF\0") && i + 16 <= b.len() {
            dichte.copy_from_slice(&b[i + 11..i + 16]);
        }
        if matches!(art, 0xc0..=0xcf) && !matches!(art, 0xc4 | 0xc8 | 0xcc) {
            (hoehe, breite) = (zahl(&b[i + 5..i + 7]) as u16, zahl(&b[i + 7..i + 9]) as u16);
            break;
        }
        i += 2 + laenge;
    }
    let (breite, hoehe) = (breite.max(1), hoehe.max(1));
    let mut aus = vec![0xff, 0xd8, 0xff, 0xe0, 0, 16];
    aus.extend(b"JFIF\0\x01\x01");
    aus.extend(dichte);
    aus.extend([0, 0, 0xff, 0xdb, 0, 67, 0]);
    aus.extend([1; 64]);
    aus.extend([0xff, 0xc0, 0, 11, 8]);
    aus.extend([hoehe.to_be_bytes(), breite.to_be_bytes()].concat());
    aus.extend([1, 1, 0x11, 0]);
    // Zwei Tabellen mit je einem Zeichen: „keine Änderung“ und „Ende des Blocks“, beide als Bit 0.
    for tafel in [0x00, 0x10] {
        aus.extend([0xff, 0xc4, 0, 20, tafel, 1]);
        aus.extend([0; 15]);
        aus.push(0);
    }
    aus.extend([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]);
    let bits = usize::from(breite).div_ceil(8) * usize::from(hoehe).div_ceil(8) * 2;
    aus.extend(vec![0; bits / 8]);
    if bits % 8 > 0 {
        aus.push(0xff >> (bits % 8));
    }
    aus.extend([0xff, 0xd9]);
    aus
}

fn pdf(b: &[u8]) -> Vec<u8> {
    let mut seiten: Vec<[f32; 4]> = Vec::new();
    if let Ok(dok) = lopdf::Document::load_mem(b) {
        for id in dok.get_pages().into_values() {
            let mut knoten = dok.get_dictionary(id).ok();
            let mut kasten = None;
            // Die Größe kann auch weiter oben im Baum stehen.
            for _ in 0..20 {
                let Some(k) = knoten else { break };
                let feld = [&b"CropBox"[..], b"MediaBox"].iter().find_map(|n| k.get(n).ok());
                let feld = feld.and_then(|f| dok.dereference(f).ok()).and_then(|(_, f)| f.as_array().ok().cloned());
                let werte: Vec<f32> = feld.iter().flatten().filter_map(|w| dok.dereference(w).ok()?.1.as_float().ok()).collect();
                if let Ok(w) = <[f32; 4]>::try_from(werte) {
                    kasten = Some(w);
                    break;
                }
                knoten = k.get(b"Parent").ok().and_then(|p| p.as_reference().ok()).and_then(|p| dok.get_dictionary(p).ok());
            }
            seiten.push(kasten.unwrap_or([0.0, 0.0, 595.0, 842.0]));
        }
    }
    if seiten.is_empty() {
        seiten.push([0.0, 0.0, 595.0, 842.0]);
    }
    let kinder: Vec<String> = (0..seiten.len()).map(|i| format!("{} 0 R", i + 3)).collect();
    let mut teile = vec!["<</Type/Catalog/Pages 2 0 R>>".to_owned(), format!("<</Type/Pages/Count {}/Kids[{}]>>", seiten.len(), kinder.join(" "))];
    teile.extend(seiten.iter().map(|[a, b, c, d]| format!("<</Type/Page/Parent 2 0 R/Resources<<>>/MediaBox[{a} {b} {c} {d}]>>")));
    let mut aus = b"%PDF-1.4\n".to_vec();
    let mut orte = Vec::new();
    for (i, t) in teile.iter().enumerate() {
        orte.push(aus.len());
        aus.extend(format!("{} 0 obj{t}endobj\n", i + 1).bytes());
    }
    let tabelle = aus.len();
    aus.extend(format!("xref\n0 {}\n0000000000 65535 f \n", teile.len() + 1).bytes());
    orte.iter().for_each(|o| aus.extend(format!("{o:010} 00000 n \n").bytes()));
    aus.extend(format!("trailer<</Size {}/Root 1 0 R>>\nstartxref\n{tabelle}\n%%EOF\n", teile.len() + 1).bytes());
    aus
}

fn eps(b: &[u8]) -> Vec<u8> {
    let text = String::from_utf8_lossy(&b[..b.len().min(20_000)]);
    let kasten = text.lines().filter_map(|z| z.strip_prefix("%%BoundingBox:")).find_map(|z| {
        let w: Vec<i32> = z.split_whitespace().filter_map(|w| w.parse().ok()).collect();
        (w.len() == 4).then(|| format!("{} {} {} {}", w[0], w[1], w[2], w[3]))
    });
    format!("%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: {}\n%%EOF\n", kasten.unwrap_or_else(|| "0 0 400 300".into())).into_bytes()
}

fn svg(b: &[u8]) -> Vec<u8> {
    let text = String::from_utf8_lossy(b);
    let kopf = text.find("<svg").map(|i| &text[i..]).and_then(|t| t.find('>').map(|e| &t[..e])).unwrap_or("");
    let mut masse = String::new();
    for name in ["width", "height", "viewBox"] {
        let wert = kopf.split_once(&format!(" {name}=")).and_then(|(_, r)| { let q = r.chars().next()?; r[1..].split(q).next() });
        // Nur Zahlen und Einheiten. Mehr darf aus dem Original nicht durchkommen.
        if let Some(w) = wert.filter(|w| w.len() < 60 && w.chars().all(|c| c.is_ascii_digit() || " .-%,pxtcmin".contains(c))) {
            masse.push_str(&format!(" {name}=\"{w}\""));
        }
    }
    format!("<svg xmlns=\"http://www.w3.org/2000/svg\"{masse}/>\n").into_bytes()
}

#[cfg(test)]
pub mod tests {
    use super::*;

    #[test]
    fn groesse_bleibt() {
        let eins = png(b"");
        assert_eq!((zahl(&eins[16..20]), zahl(&eins[20..24])), (400, 300));
        assert_eq!(&png(&eins)[16..24], &eins[16..24]);
        let j = jpeg(b"");
        assert_eq!(jpeg(&j), j);
        let zwei = pdf(&pdf(b"kein PDF"));
        assert_eq!(lopdf::Document::load_mem(&zwei).unwrap().get_pages().len(), 1);
        assert!(String::from_utf8(eps(b"%!PS\n%%BoundingBox: 1 2 30 40\nGeheim")).unwrap().contains("1 2 30 40"));
        let s = String::from_utf8(svg(b"<?xml?><svg id=\"Geheim\" width=\"20mm\" viewBox='0 0 2 1'><text>Geheim</text></svg>")).unwrap();
        assert_eq!(s, "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20mm\" viewBox=\"0 0 2 1\"/>\n");
    }
}
