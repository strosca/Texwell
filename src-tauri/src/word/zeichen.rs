//! Einzelne Zeichen und Formeln: was in Word erlaubt ist, LaTeX aber anders geschrieben braucht.

/// Zeichen, die LaTeX nur in Formeln kennt.
fn formelzeichen(c: char) -> Option<&'static str> {
    Some(match c {
        'α' => "\\alpha", 'β' => "\\beta", 'γ' => "\\gamma", 'δ' => "\\delta", 'ε' | 'ϵ' => "\\varepsilon", 'ζ' => "\\zeta", 'η' => "\\eta",
        'θ' => "\\theta", 'ϑ' => "\\vartheta", 'ι' => "\\iota", 'κ' => "\\kappa", 'λ' => "\\lambda", 'μ' => "\\mu", 'ν' => "\\nu", 'ξ' => "\\xi",
        'π' => "\\pi", 'ρ' => "\\rho", 'ϱ' => "\\varrho", 'σ' => "\\sigma", 'ς' => "\\varsigma", 'τ' => "\\tau", 'υ' => "\\upsilon",
        'φ' => "\\varphi", 'ϕ' => "\\phi", 'χ' => "\\chi", 'ψ' => "\\psi", 'ω' => "\\omega", 'ο' => "o",
        'Γ' => "\\Gamma", 'Δ' | '∆' => "\\Delta", 'Θ' => "\\Theta", 'Λ' => "\\Lambda", 'Ξ' => "\\Xi", 'Π' => "\\Pi", 'Σ' => "\\Sigma",
        'Υ' => "\\Upsilon", 'Φ' => "\\Phi", 'Ψ' => "\\Psi", 'Ω' | '\u{2126}' => "\\Omega",
        '←' => "\\leftarrow", '→' => "\\rightarrow", '↔' => "\\leftrightarrow", '↑' => "\\uparrow", '↓' => "\\downarrow",
        '⇐' => "\\Leftarrow", '⇒' => "\\Rightarrow", '⇔' => "\\Leftrightarrow", '↦' => "\\mapsto", '⟶' => "\\longrightarrow",
        '−' => "-", '∓' => "\\mp", '∙' | '⋅' => "\\cdot", '∗' => "*", '∘' | '○' => "\\circ", '⊗' => "\\otimes", '⊕' => "\\oplus",
        '≤' | '⩽' => "\\leq", '≥' | '⩾' => "\\geq", '≪' => "\\ll", '≫' => "\\gg", '≠' => "\\neq", '≈' => "\\approx", '≡' => "\\equiv", '≅' => "\\cong",
        '∼' => "\\sim", '≃' => "\\simeq", '≙' => "\\triangleq", '∝' => "\\propto", '∞' => "\\infty", '∂' => "\\partial", '∇' => "\\nabla", '√' => "\\surd",
        '∑' => "\\sum", '∏' => "\\prod", '∫' => "\\int", '∮' => "\\oint", '∈' => "\\in", '∉' => "\\notin", '∋' => "\\ni",
        '⊂' => "\\subset", '⊆' => "\\subseteq", '⊃' => "\\supset", '⊇' => "\\supseteq", '∪' => "\\cup", '∩' => "\\cap", '∅' => "\\emptyset", '∖' => "\\setminus",
        '∀' => "\\forall", '∃' => "\\exists", '∧' => "\\wedge", '∨' => "\\vee", '⊥' => "\\perp", '∥' => "\\parallel", '∠' => "\\angle", '∣' => "\\mid",
        'ℝ' => "\\mathbb{R}", 'ℕ' => "\\mathbb{N}", 'ℤ' => "\\mathbb{Z}", 'ℚ' => "\\mathbb{Q}", 'ℂ' => "\\mathbb{C}", 'ℓ' => "\\ell", 'ℏ' => "\\hbar",
        '⟨' => "\\langle", '⟩' => "\\rangle", '⌈' => "\\lceil", '⌉' => "\\rceil", '⌊' => "\\lfloor", '⌋' => "\\rfloor", '⋯' => "\\cdots", '⋮' => "\\vdots",
        '′' => "'", '″' => "''", '✓' | '✔' | '\u{f0fc}' => "\\checkmark", '✗' | '✘' | '\u{f0fb}' => "\\times", '☐' | '□' | '\u{f0a8}' => "\\square", '☑' | '☒' => "\\boxtimes",
        '■' | '▪' | '\u{f0a7}' => "\\blacksquare", '▲' => "\\blacktriangle", '★' => "\\bigstar", '\u{f0e0}' => "\\rightarrow", '\u{f0e8}' => "\\Rightarrow",
        '½' => "\\tfrac{1}{2}", '⅓' => "\\tfrac{1}{3}", '⅔' => "\\tfrac{2}{3}", '⅛' => "\\tfrac{1}{8}",
        _ => return None,
    })
}

/// Hoch- und tiefgestellte Zeichen, die es in den Schriften von LaTeX nicht gibt.
fn gestellt(c: char) -> Option<(bool, char)> {
    Some(match c {
        '⁰' => (true, '0'), '⁴'..='⁹' => (true, char::from(b'4' + (c as u32 - 0x2074) as u8)),
        '⁺' => (true, '+'), '⁻' => (true, '-'), 'ⁿ' => (true, 'n'),
        '₀'..='₉' => (false, char::from(b'0' + (c as u32 - 0x2080) as u8)),
        '₊' => (false, '+'), '₋' => (false, '-'),
        _ => return None,
    })
}

/// Setzt getrennt gespeicherte Umlaute zusammen, wie sie auf dem Mac entstehen: a und ¨ zu ä.
fn zusammensetzen(text: &str) -> String {
    let mut aus = String::with_capacity(text.len());
    for c in text.chars() {
        let paare = match c {
            '\u{308}' => "aäoöuüAÄOÖUÜeëiïyÿ",
            '\u{301}' => "aáeéiíoóuúAÁEÉIÍOÓUÚcćnńsśzźyý",
            '\u{300}' => "aàeèiìoòuùAÀEÈIÌOÒUÙ",
            '\u{302}' => "aâeêiîoôuûAÂEÊIÎOÔUÛ",
            '\u{303}' => "aãnñoõAÃNÑOÕ",
            '\u{30c}' => "cčsšzžrřeěnňCČSŠZŽRŘEĚNŇ",
            '\u{327}' => "cçCÇ",
            '\u{30a}' => "aåuůAÅUŮ",
            _ => {
                aus.push(c);
                continue;
            }
        };
        let paare: Vec<char> = paare.chars().collect();
        let davor = aus.pop();
        match paare.chunks(2).find(|p| Some(p[0]) == davor) {
            Some(p) => aus.push(p[1]),
            None => {
                aus.extend(davor);
                aus.push(c);
            }
        }
    }
    aus
}

/// Druckt pdfLaTeX dieses Zeichen mit T1-Schriften ohne Weiteres?
fn druckbar(c: char) -> bool {
    matches!(c, ' '..='~' | '¡'..='¬' | '®'..='ÿ' | 'Ā'..='ĥ' | 'Ĩ'..='ķ' | 'Ĺ'..='ľ' | 'Ł'..='ň' | 'Ŋ'..='ť' | 'Ũ'..='ž' | '–' | '—' | '‘' | '’' | '‚' | '“' | '”' | '„' | '†' | '‡' | '•' | '…' | '‰' | '‹' | '›' | '€' | '™')
}

pub struct Schrift {
    pub deutsch: bool,
    /// Überschriften stehen auch in den Lesezeichen des PDFs, dort gehen keine Formeln.
    pub kopf: bool,
    /// Zeichen, die sich nicht übernehmen ließen.
    pub fremd: std::collections::BTreeSet<char>,
}

impl Schrift {
    /// Normaler Text. `davor` ist das Zeichen vor dem Text, danach steht darin das letzte.
    pub fn text(&mut self, text: &str, davor: &mut Option<char>) -> String {
        let mut aus = String::with_capacity(text.len() + 8);
        for c in zusammensetzen(text).chars() {
            match c {
                '\\' => aus.push_str("\\textbackslash{}"),
                '{' | '}' | '$' | '&' | '#' | '_' | '%' => aus.extend(['\\', c]),
                '^' => aus.push_str("\\textasciicircum{}"),
                '~' => aus.push_str("\\textasciitilde{}"),
                // Gerade Anführungszeichen wären für babel ein Befehl.
                '"' if davor.is_some_and(|d| d.is_ascii_digit()) => aus.push_str("''"),
                '"' => aus.push(match (davor.is_none_or(|d| d.is_whitespace() || "([{/–—-".contains(d)), self.deutsch) {
                    (true, true) => '„',
                    (false, true) | (true, false) => '“',
                    (false, false) => '”',
                }),
                // Zwei davon macht LaTeX sonst zu einem anderen Zeichen.
                '-' | '<' | '>' if *davor == Some(c) => aus.extend(['{', '}', c]),
                '\u{a0}' => aus.push('~'),
                '\u{2009}' | '\u{202f}' | '\u{200a}' | '\u{2006}' => aus.push_str("\\,"),
                '\u{2002}'..='\u{2008}' | '\t' | '\n' | '\r' => aus.push(' '),
                '\u{ad}' => aus.push_str("\\-"),
                '\u{2010}' | '\u{2011}' => aus.push('-'),
                '\u{2012}' => aus.push('–'),
                '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}' | '\u{feff}' | '\u{fe00}'..='\u{fe0f}' => continue,
                '●' | '\u{f0b7}' => aus.push('•'),
                'ﬀ' => aus.push_str("ff"),
                'ﬁ' => aus.push_str("fi"),
                'ﬂ' => aus.push_str("fl"),
                _ if self.kopf && formelzeichen(c).is_some() => aus.push_str(&format!("\\texorpdfstring{{${}$}}{{{c}}}", formelzeichen(c).unwrap_or_default())),
                _ if formelzeichen(c).is_some() => aus.push_str(&format!("${}$", formelzeichen(c).unwrap_or_default())),
                _ if druckbar(c) => aus.push(c),
                _ => match gestellt(c) {
                    Some((hoch, z)) => aus.push_str(&format!("\\text{}script{{{z}}}", if hoch { "super" } else { "sub" })),
                    None => {
                        self.fremd.insert(c);
                        aus.push_str("[?]");
                    }
                },
            }
            *davor = Some(c);
        }
        aus
    }

    /// Quelltext steht wörtlich in der Datei, nur Unbekanntes muss weg.
    pub fn quelltext(&mut self, text: &str) -> String {
        zusammensetzen(text)
            .chars()
            .map(|c| match c {
                '\n' => c,
                '\t' | '\u{a0}' => ' ',
                _ if druckbar(c) => c,
                _ => {
                    self.fremd.insert(c);
                    '?'
                }
            })
            .collect()
    }

    /// Räumt eine Formel von Pandoc auf: Wörter aufrecht, Zeichen als Befehle.
    pub fn formel(&mut self, tex: &str) -> String {
        let z: Vec<char> = zusammensetzen(tex).chars().filter(|c| !matches!(c, '\u{200b}'..='\u{200f}' | '\u{2060}'..='\u{2064}' | '\u{feff}')).collect();
        let mut aus = String::with_capacity(tex.len());
        let mut i = 0;
        while i < z.len() {
            let c = z[i];
            if c == '\\' {
                let ende = (i + 1..z.len()).find(|&j| !z[j].is_ascii_alphabetic()).unwrap_or(z.len()).max(i + 2).min(z.len());
                let befehl: String = z[i..ende].iter().collect();
                i = ende;
                match befehl.as_str() {
                    // Darin gilt schon die Schrift für Text.
                    "\\text" | "\\textbf" | "\\textit" | "\\mbox" | "\\textrm" if z.get(i) == Some(&'{') => {
                        let mut tiefe = 0;
                        let schluss = (i..z.len()).find(|&j| {
                            tiefe += match z[j] { '{' => 1, '}' => -1, _ => 0 };
                            tiefe == 0
                        });
                        let schluss = schluss.unwrap_or(z.len() - 1);
                        let innen: String = z[i..=schluss].iter().collect();
                        aus.push_str(&befehl);
                        aus.extend(innen.chars().map(|c| if c == '\u{a0}' { '~' } else { c }));
                        i = schluss + 1;
                    }
                    "\\bullet" => aus.push_str("\\cdot"),
                    _ => aus.push_str(&befehl),
                }
            } else if c.is_alphabetic() && formelzeichen(c).is_none() {
                let ende = (i..z.len()).find(|&j| !z[j].is_alphabetic() || formelzeichen(z[j]).is_some()).unwrap_or(z.len());
                let wort: String = z[i..ende].iter().collect();
                // `_{max}` ist ein Wort, `_{ij}` sind zwei Zeichen.
                let gestellt = i >= 2 && z[i - 1] == '{' && matches!(z[i - 2], '_' | '^') && z.get(ende) == Some(&'}');
                let bekannt = ["max", "min", "ges", "eff", "kin", "pot", "rel", "abs", "tot", "ref", "ein", "aus", "mit", "krit", "soll", "ist", "opt"];
                if !wort.is_ascii() || (gestellt && (ende - i >= 4 || bekannt.contains(&wort.as_str()))) {
                    if wort.chars().all(druckbar) {
                        aus.push_str(&format!("\\text{{{wort}}}"));
                    } else {
                        self.fremd.extend(wort.chars().filter(|c| !druckbar(*c)));
                        aus.push('?');
                    }
                } else {
                    aus.push_str(&wort);
                }
                i = ende;
            } else {
                match formelzeichen(c) {
                    Some(b) => {
                        aus.push_str(b);
                        if b.ends_with(|c: char| c.is_ascii_alphabetic()) && b.starts_with('\\') && z.get(i + 1).is_some_and(|n| n.is_ascii_alphabetic()) {
                            aus.push(' ');
                        }
                    }
                    None if c.is_ascii() => aus.push(c),
                    None => match c {
                        '\u{a0}' | '\u{2002}'..='\u{200a}' | '\u{202f}' => aus.push_str("\\,"),
                        '°' => aus.push_str("^{\\circ}"),
                        '×' => aus.push_str("\\times "),
                        '÷' => aus.push_str("\\div "),
                        '±' => aus.push_str("\\pm "),
                        '·' => aus.push_str("\\cdot "),
                        '¬' => aus.push_str("\\neg "),
                        '…' => aus.push_str("\\dots "),
                        '–' | '—' => aus.push('-'),
                        _ if druckbar(c) => aus.push_str(&format!("\\text{{{c}}}")),
                        _ => {
                            self.fremd.insert(c);
                            aus.push('?');
                        }
                    },
                }
                i += 1;
            }
        }
        // Eine leere Zeile beendet in LaTeX die Formel.
        aus.lines().map(str::trim_end).filter(|z| !z.is_empty()).collect::<Vec<_>>().join("\n")
    }
}

/// Macht aus einer Überschrift einen Datei- oder Labelnamen: „Größe der Welle“ wird `groesse-der-welle`.
pub fn kurzname(text: &str) -> String {
    let mut aus = String::new();
    for c in zusammensetzen(text).to_lowercase().chars() {
        match c {
            'ä' => aus.push_str("ae"),
            'ö' => aus.push_str("oe"),
            'ü' => aus.push_str("ue"),
            'ß' => aus.push_str("ss"),
            'é' | 'è' | 'ê' => aus.push('e'),
            'á' | 'à' | 'â' => aus.push('a'),
            'a'..='z' | '0'..='9' => aus.push(c),
            _ if !aus.is_empty() && !aus.ends_with('-') => aus.push('-'),
            _ => {}
        }
    }
    if aus.len() > 40 {
        aus.truncate(41);
        aus.truncate(aus.rfind('-').unwrap_or(40));
    }
    aus.trim_end_matches('-').into()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn schrift() -> Schrift {
        Schrift { deutsch: true, kopf: false, fremd: Default::default() }
    }

    #[test]
    fn text_wird_sicher_und_bleibt_lesbar() {
        let t = |s: &str| schrift().text(s, &mut None);
        assert_eq!(t("50 % von A_B & C# {x} 5$ ~ ^ \\"), "50 \\% von A\\_B \\& C\\# \\{x\\} 5\\$ \\textasciitilde{} \\textasciicircum{} \\textbackslash{}");
        assert_eq!(t("Sie sagt \"ja\" (\"nein\"), 5\""), "Sie sagt „ja“ („nein“), 5''");
        assert_eq!(t("a\u{308}Größe 5\u{a0}°C, α→β, x₂⁵ -- m²"), "äGröße 5~°C, $\\alpha$$\\rightarrow$$\\beta$, x\\textsubscript{2}\\textsuperscript{5} -{}- m²");
        let mut s = schrift();
        assert_eq!(s.text("a漢b\u{200b}", &mut None), "a[?]b");
        assert_eq!(s.fremd.into_iter().collect::<String>(), "漢");
        assert_eq!(Schrift { deutsch: false, ..schrift() }.text("\"a\"", &mut None), "“a”");
    }

    #[test]
    fn formeln_werden_aufgeraeumt() {
        let f = |s: &str| schrift().formel(s);
        assert_eq!(f("E = \\frac{1}{2}m \\bullet v_{zulässig}"), "E = \\frac{1}{2}m \\cdot v_{\\text{zulässig}}");
        assert_eq!(f("a_{ij} + b_{max} \\leq αx\n\n\\text{für alle Größen}"), "a_{ij} + b_{\\text{max}} \\leq \\alpha x\n\\text{für alle Größen}");
        assert_eq!(f("90°\\\\ x"), "90^{\\circ}\\\\ x");
        assert_eq!(f("\\"), "\\");
    }

    #[test]
    fn namen_fuer_dateien() {
        assert_eq!(kurzname("  Größe & Maß: Übung 3! "), "groesse-mass-uebung-3");
        assert_eq!(kurzname("Der Versuchsaufbau für große Längen im Labor der Universität"), "der-versuchsaufbau-fuer-grosse-laengen");
        assert_eq!(kurzname("漢"), "");
    }
}
