//! Bilder aus Word: PNG und JPEG bleiben, wie sie sind. Den Rest (EMF, WMF, GIF, BMP, TIFF) zeichnet Windows als PNG.

use std::{fs, path::Path};

/// Welche Endung das Bild wirklich braucht. In Word-Dateien stimmt die vorhandene nicht immer.
pub fn direkt(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("png"),
        [0xff, 0xd8, 0xff, ..] => Some("jpg"),
        _ => None,
    }
}

/// Schreibt das Bild als PNG. `zoll` ist die Größe im Dokument, danach richtet sich die Auflösung.
#[cfg(windows)]
pub fn als_png(quelle: &Path, ziel: &Path, zoll: Option<(f64, f64)>) -> bool {
    use std::{os::windows::ffi::OsStrExt, ptr::null_mut};
    use windows_sys::{Win32::Graphics::GdiPlus::*, core::GUID};
    const PNG: GUID = GUID::from_u128(0x557cf406_1a04_11d3_9a73_0000f81ef32e);
    const PIXEL_24_RGB: i32 = 0x0002_1808;
    const DPI: f64 = 400.0;
    const MAX: f64 = 5000.0;
    let weit = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
    let (von, nach) = (weit(quelle), weit(ziel));
    unsafe {
        let mut marke = 0;
        // Ohne fremde Bildleser: Die Datei kann von irgendwoher kommen.
        let start = GdiplusStartupInput { GdiplusVersion: 1, SuppressExternalCodecs: 1, ..Default::default() };
        if GdiplusStartup(&mut marke, &start, null_mut()) != 0 {
            return false;
        }
        let mut bild = null_mut();
        let mut gut = GdipLoadImageFromFile(von.as_ptr(), &mut bild) == 0;
        if gut {
            let mut art = 0;
            GdipGetImageType(bild, &mut art);
            if art == ImageTypeMetafile {
                let (mut b, mut h) = (0, 0);
                GdipGetImageWidth(bild, &mut b);
                GdipGetImageHeight(bild, &mut h);
                let (b, h) = zoll.map_or((b as f64 * 3.0, h as f64 * 3.0), |(b, h)| (b * DPI, h * DPI));
                let kleiner = (MAX / b.max(h)).min(1.0);
                let (b, h) = ((b * kleiner).round().max(1.0) as i32, (h * kleiner).round().max(1.0) as i32);
                let (mut flaeche, mut stift) = (null_mut(), null_mut());
                gut = GdipCreateBitmapFromScan0(b, h, 0, PIXEL_24_RGB, std::ptr::null(), &mut flaeche) == 0;
                if gut {
                    gut = GdipGetImageGraphicsContext(flaeche.cast(), &mut stift) == 0
                        && GdipGraphicsClear(stift, 0xffff_ffff) == 0
                        && GdipSetInterpolationMode(stift, InterpolationModeHighQualityBicubic) == 0
                        && GdipDrawImageRectI(stift, bild, 0, 0, b, h) == 0
                        && GdipSaveImageToFile(flaeche.cast(), nach.as_ptr(), &PNG, std::ptr::null()) == 0;
                    if !stift.is_null() {
                        GdipDeleteGraphics(stift);
                    }
                    GdipDisposeImage(flaeche.cast());
                }
            } else {
                gut = GdipSaveImageToFile(bild, nach.as_ptr(), &PNG, std::ptr::null()) == 0;
            }
            GdipDisposeImage(bild);
        }
        GdiplusShutdown(marke);
        if !gut {
            let _ = fs::remove_file(ziel);
        }
        gut
    }
}

#[cfg(not(windows))]
pub fn als_png(_: &Path, ziel: &Path, _: Option<(f64, f64)>) -> bool {
    let _ = fs::remove_file(ziel);
    false
}
