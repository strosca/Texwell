//! Setzt das PDF für Claude. TeX darf hier nur den eigenen Ordner und TeX Live lesen, sonst käme über
//! `\input{C:/…}` jede Datei dieses PCs hinein. Seit TeX Live 2026 sperrt TeX das nicht mehr selbst. Deshalb
//! prüft Texwell nach jedem Durchgang die Liste der gelesenen Dateien und verwirft im Zweifel alles.
//! Geht nur mit pdfLaTeX: LuaLaTeX und XeLaTeX lesen auch Dateien, die nicht in der Liste stehen.

use super::{Abbruch, HOECHSTENS, Orte, ausfuehren_mit, notizen, text, texlive::Tex, umgebung, und_in_quellen};
use crate::{
    dateien::{Ergebnis, fehler},
    privat::leitung::liegt_in,
};
use std::{
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    process::Command,
};

const DURCHGAENGE: usize = 5;

pub struct Satz<'a> {
    tex: &'a Tex,
    orte: Orte,
    hilfsordner: PathBuf,
    abbruch: &'a Abbruch,
}

/// PDF und Protokoll. `None`, wenn der Lauf abgebrochen wurde.
pub fn setzen(tex: &Tex, bau: &Path, haupt: &str, abbruch: &Abbruch) -> Ergebnis<Option<(Option<Vec<u8>>, String)>> {
    let orte = Orte::neu(bau, haupt)?;
    let hilfsordner = orte.ordner.join(".texwell");
    fs::create_dir_all(hilfsordner.join("leer")).map_err(|e| fehler("Der Ordner für Hilfsdateien ließ sich nicht anlegen", e))?;
    orte.spiegeln(&hilfsordner)?;
    let satz = Satz { tex, orte, hilfsordner, abbruch };
    let r = satz.laufen();
    if r.is_err() {
        // Was TeX gelesen hat, kann schon in den Hilfsdateien stehen.
        fs::remove_dir_all(&satz.hilfsordner).map_err(|e| fehler("Die Hilfsdateien ließen sich nicht löschen", e))?;
    }
    r
}

/// Steht in der Steuerdatei für Biber ein Pfad, der hinausführt? Sie kann aus dem Dokument stammen.
fn bcf_fuehrt_hinaus(bcf: &str, tiefe: usize) -> bool {
    let fremd = |t: &str| t.starts_with(['/', '\\', '~']) || t.contains("&#") || t.as_bytes().get(1) == Some(&b':') || crate::privat::kopie::fuehrt_hinaus(t, tiefe);
    bcf.split("<!").skip(1).any(|r| !r.starts_with("--")) || bcf.split('<').filter_map(|s| s.split_once('>')).any(|(_, t)| fremd(t.trim()))
}

impl Satz<'_> {
    fn befehl(&self, name: &str) -> Command {
        let mut b = self.tex.befehl(name);
        for n in ["TEXINPUTS", "BIBINPUTS", "BSTINPUTS"] {
            b.env_remove(n);
        }
        umgebung(&mut b, &self.orte);
        // Ohne `shell_escape=f` verriete \input{|"kpsewhich …"} den Benutzernamen.
        b.env("shell_escape", "f").env("openout_any", "p");
        // Eigene Dateien des Nutzers außerhalb des Projekts zählen hier nicht.
        for n in ["TEXMFHOME", "TEXMFVAR", "TEXMFCONFIG"] {
            b.env(n, self.hilfsordner.join("leer"));
        }
        b
    }

    fn starten(&self, befehl: &mut Command) -> Ergebnis<bool> {
        let ende = ausfuehren_mit(befehl, Some(self.abbruch), HOECHSTENS, |_| {}, |_| {}).map_err(|e| fehler("LaTeX ließ sich nicht starten", e))?;
        Ok(!self.abbruch.ist_ab() && !ende.zeit_um)
    }

    /// Alle Pfade müssen in der Kopie oder in TeX Live liegen.
    fn pruefen<'a>(&self, ab: &Path, pfade: impl Iterator<Item = &'a str>) -> Ergebnis<()> {
        let lokal = self.tex.wurzel.parent().unwrap_or(&self.tex.wurzel).join("texmf-local");
        for p in pfade {
            let voll = ab.join(p);
            if ![&self.orte.projekt, &self.tex.wurzel, &lokal].iter().any(|o| liegt_in(o, &voll.to_string_lossy())) {
                return Err("Das Dokument liest eine Datei außerhalb des Projekts.".into());
            }
        }
        Ok(())
    }

    /// Nur neu rechnen, wenn sich etwas daran geändert hat.
    fn schon_da(&self, name: &str, eingabe: &str) -> Ergebnis<bool> {
        let mut h = DefaultHasher::new();
        eingabe.hash(&mut h);
        for (pfad, datei) in self.orte.auffindbar()?.iter().filter(|(p, _)| [".bib", ".bst"].iter().any(|e| p.to_lowercase().ends_with(e))) {
            (pfad, fs::read(datei).ok()).hash(&mut h);
        }
        let (ort, neu) = (self.hilfsordner.join(format!("{name}.stand")), h.finish().to_string());
        if text(&ort) == neu {
            return Ok(true);
        }
        fs::write(ort, neu).map_err(|e| fehler("Hilfsdateien", e))?;
        Ok(false)
    }

    /// Was BibTeX wissen muss, auch aus den Kapiteln mit \include.
    fn zitate(&self, aux: &str, liste: &mut String, tiefe: usize) {
        for z in text(&self.hilfsordner.join(aux)).lines() {
            if ["\\citation{", "\\bibdata{", "\\bibstyle{"].iter().any(|b| z.starts_with(b)) {
                liste.push_str(z);
                liste.push('\n');
            } else if let Some(a) = z.strip_prefix("\\@input{").and_then(|r| r.split('}').next()).filter(|a| tiefe < 3 && liegt_in(&self.hilfsordner, a)) {
                self.zitate(a, liste, tiefe + 1);
            }
        }
    }

    fn literatur(&self) -> Ergebnis<bool> {
        let stamm = &self.orte.stamm;
        let bcf = text(&self.orte.hilfs("bcf"));
        if !bcf.is_empty() {
            let tiefe = self.orte.hinauf().map_or(0, |h| h.split('/').count());
            if bcf_fuehrt_hinaus(&bcf, tiefe) {
                return Err("Das Literaturverzeichnis liest eine Datei außerhalb des Projekts.".into());
            }
            if self.schon_da("biber", &bcf)? {
                return Ok(true);
            }
            let mut b = self.befehl("biber.exe");
            b.args(["--noconf", "--output-directory=.texwell"]);
            if let Some(hinauf) = self.orte.biber_hinauf()? {
                b.arg(format!("--input-directory={hinauf}"));
            }
            return self.starten(b.arg(stamm));
        }
        let mut aux = String::new();
        self.zitate(&format!("{stamm}.aux"), &mut aux, 0);
        if aux.contains("\\bibdata{") && !self.schon_da("bibtex", &aux)? {
            // Eine eigene Liste neben den Hilfsdateien: So läuft BibTeX im Ordner der Hauptdatei und versteht `../`.
            let liste = self.hilfsordner.join("zitate");
            fs::write(liste.with_extension("aux"), &aux).map_err(|e| fehler("Hilfsdateien", e))?;
            let weiter = self.starten(self.befehl("bibtex.exe").arg(".texwell/zitate"))?;
            let blg = text(&liste.with_extension("blg"));
            let gelesen = blg.lines().filter_map(|z| z.split_once(": ").filter(|(v, _)| v.starts_with("Database file #") || *v == "The style file").map(|z| z.1));
            self.pruefen(&self.orte.ordner, gelesen)?;
            let _ = fs::copy(liste.with_extension("bbl"), self.orte.hilfs("bbl"));
            return Ok(weiter);
        }
        Ok(true)
    }

    fn register(&self) -> Ergebnis<bool> {
        let idx = text(&self.orte.hilfs("idx"));
        if idx.is_empty() || self.schon_da("makeindex", &idx)? {
            return Ok(true);
        }
        let mut b = self.befehl("makeindex.exe");
        self.starten(b.current_dir(&self.hilfsordner).args(["-q", &format!("{}.idx", self.orte.stamm)]))
    }

    fn laufen(&self) -> Ergebnis<Option<(Option<Vec<u8>>, String)>> {
        for _ in 0..DURCHGAENGE {
            let vorher = notizen(&self.hilfsordner);
            for e in ["pdf", "fls", "log"] {
                let _ = fs::remove_file(self.orte.hilfs(e));
            }
            let mut b = self.befehl("pdflatex.exe");
            b.args(["-recorder", "-no-shell-escape", "-output-directory=.texwell", "-interaction=nonstopmode", "-file-line-error"]);
            b.arg(format!("-jobname={}", self.orte.stamm)).arg(format!("{}\\input{{{}}}", und_in_quellen(&self.orte)?, self.orte.name));
            let weiter = self.starten(&mut b)?;
            let fls = text(&self.orte.hilfs("fls"));
            // Ohne Liste weiß Texwell nicht, was TeX gelesen hat.
            if fls.is_empty() && weiter {
                return Err("TeX hat nicht aufgeschrieben, was es gelesen hat.".into());
            }
            self.pruefen(&self.orte.ordner, fls.lines().filter_map(|z| z.strip_prefix("INPUT ").or_else(|| z.strip_prefix("OUTPUT "))))?;
            if !weiter || !self.orte.hilfs("pdf").is_file() {
                break;
            }
            if !self.literatur()? || !self.register()? || notizen(&self.hilfsordner) == vorher {
                break;
            }
        }
        if self.abbruch.ist_ab() {
            return Ok(None);
        }
        Ok(Some((fs::read(self.orte.hilfs("pdf")).ok(), text(&self.orte.hilfs("log")))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::kompilieren::texlive;

    /// Das PDF als Text, oder der Grund, warum es keines gibt.
    fn satz(haupt: &str, dateien: &[(&str, String)]) -> Option<Result<String, String>> {
        let tex = texlive::finden()?;
        let t = tempfile::tempdir().unwrap();
        for (p, inhalt) in dateien {
            let ziel = t.path().join("bau").join(p);
            fs::create_dir_all(ziel.parent().unwrap()).unwrap();
            fs::write(ziel, inhalt.replace("DRAUSSEN", &t.path().to_string_lossy().replace('\\', "/"))).unwrap();
        }
        fs::write(t.path().join("f.tex"), "FREMDES").unwrap();
        fs::write(t.path().join("f.bib"), "@book{k,title={FREMDES},author={A B},year=2000}").unwrap();
        let bau = t.path().join("bau");
        Some(setzen(&tex, &bau, haupt, &Abbruch::default()).map(|r| {
            let (pdf, log) = r.unwrap();
            fs::write(t.path().join("x.pdf"), pdf.unwrap_or_else(|| panic!("{log}"))).unwrap();
            let aus = tex.befehl("pdftotext.exe").arg(t.path().join("x.pdf")).arg("-").output().unwrap().stdout;
            String::from_utf8_lossy(&aus).into_owned()
        }))
    }
    fn dokument(text: &str) -> String {
        format!("\\documentclass{{article}}\\begin{{document}}Hallo {text}\\end{{document}}")
    }

    #[test]
    fn nichts_von_draussen() {
        for boese in [
            "\\input{DRAUSSEN/f}",
            "\\input{../f}",
            "\\newread\\r\\openin\\r=DRAUSSEN/f.tex \\read\\r to\\z \\z",
            "\\pdffiledump length 9 {DRAUSSEN/f.tex}",
            "\\immediate\\pdfobj stream file {DRAUSSEN/f.tex}",
            "\\edef\\p{\\string.\\string.}\\input{\\p/f}",
            "\\cite{k}\\bibliographystyle{plain}\\bibliography{DRAUSSEN/f}",
            "\\cite{k}\\bibliographystyle{plain}\\bibliography{../f}",
        ] {
            let Some(r) = satz("main.tex", &[("main.tex", dokument(boese))]) else { return };
            assert!(r.is_err(), "{boese}: {r:?}");
        }
        let biber = "\\documentclass{article}\\usepackage{biblatex}\\addbibresource{DRAUSSEN/f.bib}\\begin{document}\\cite{k}\\printbibliography\\end{document}";
        assert!(satz("main.tex", &[("main.tex", biber.into())]).unwrap().is_err());
    }

    #[test]
    fn keine_programme() {
        let haupt = dokument("\\openin1=|\"kpsewhich -var-value=USERPROFILE\" \\ifeof1 zu\\else offen\\fi");
        let Some(r) = satz("main.tex", &[("main.tex", haupt)]) else { return };
        assert!(r.as_ref().is_ok_and(|t| t.contains("Hallo zu")), "{r:?}");
    }

    #[test]
    fn steuerdatei_fuer_biber() {
        let quelle = |t: &str| format!("<?xml version=\"1.0\"?><!-- A --><bcf:datasource type=\"file\">{t}</bcf:datasource>");
        assert!(!bcf_fuehrt_hinaus(&quelle("literatur.bib"), 0) && !bcf_fuehrt_hinaus(&quelle("../a.bib"), 1));
        for t in ["C:/a.bib", "../a.bib", "//x/y.bib", "C&#58;/a.bib", "~/a.bib", "<![CDATA[x]]>"] {
            assert!(bcf_fuehrt_hinaus(&quelle(t), 0), "{t}");
        }
    }

    /// Verzeichnis, Verweise, Kapitel, Quellen und Register, auch mit der Hauptdatei im Unterordner.
    #[test]
    fn alles_gewoehnliche_geht() {
        let bib = "@book{k,title={Waermelehre},author={Otto Probe},year=2000}";
        let haupt = |davor: &str, danach: &str| format!("\\documentclass{{report}}\\usepackage{{makeidx}}\\makeindex {davor}\\begin{{document}}\\tableofcontents\\include{{kapitel/eins}}Siehe \\ref{{a}}.{danach}\\printindex\\end{{document}}");
        let kapitel = "\\chapter{Drift}\\label{a}Text \\cite{k}\\index{Feder}";
        let bibtex = haupt("", "\\bibliographystyle{plain}\\bibliography{quellen}");
        let biber = haupt("\\usepackage{biblatex}\\addbibresource{../quellen.bib}", "\\printbibliography");
        let c = bibtex.replace("{quellen}", "{../quellen}");
        let Some(a) = satz("main.tex", &[("main.tex", bibtex), ("kapitel/eins.tex", kapitel.into()), ("quellen.bib", bib.into())]) else { return };
        let b = satz("tex/main.tex", &[("tex/main.tex", biber), ("tex/kapitel/eins.tex", kapitel.into()), ("quellen.bib", bib.into())]).unwrap();
        let c = satz("tex/main.tex", &[("tex/main.tex", c), ("tex/kapitel/eins.tex", kapitel.into()), ("quellen.bib", bib.into())]).unwrap();
        for t in [a, b, c] {
            let t = t.unwrap();
            for w in ["Siehe 1", "Otto Probe", "Waermelehre", "Feder", "Contents", "Text [1]"] {
                assert!(t.contains(w), "{w}: {t}");
            }
        }
    }
}
