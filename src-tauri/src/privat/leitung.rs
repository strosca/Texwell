//! Alles, was zwischen der Oberfläche und Claude hin- und hergeht. Hinaus geht es zensiert, herein mit den
//! echten Angaben und Pfaden. Hier sitzt auch die zweite Sperre, falls Claude Code seine eigene einmal nicht beachtet.

use super::kopie::Kopie;
use crate::dateien::Ergebnis;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    path::{Component, Path, PathBuf},
};

/// Nur damit arbeitet Claude. Programme starten gehört nicht dazu: Unter Windows gilt die Sperre für sie nicht.
pub const WERKZEUGE: [&str; 8] = ["Read", "Edit", "Write", "Glob", "Grep", "AskUserQuestion", "TodoWrite", "ExitPlanMode"];
const STEUERN: [&str; 5] = ["initialize", "get_usage", "set_model", "set_permission_mode", "interrupt"];
const MODI: [&str; 4] = ["default", "acceptEdits", "plan", "auto"];
/// Andere Befehle könnten die Sperre ändern, etwa `/add-dir`.
pub const BEFEHLE: [&str; 5] = ["compact", "context", "cost", "usage", "model"];

pub enum Herein {
    Zeile(String),
    /// Texwell antwortet selbst, der Nutzer bekommt nichts zu sehen.
    Antwort(String),
    /// Etwas stimmt nicht: Claude sofort beenden.
    Halt(String),
}

#[derive(Default)]
pub struct Leitung {
    /// Offene Rückfragen mit dem, was Claude wirklich geschickt hat.
    fragen: HashMap<String, (String, Value, Value)>,
    /// Werkzeuge, die hinauswollten. Ihr Ergebnis muss ein Fehler sein.
    verdacht: HashSet<String>,
    /// Ein angefangener Platzhalter am Ende des letzten Textstücks.
    rest: String,
}

/// Wendet `tun` auf jeden Text an, aber nicht auf Bilder und PDFs.
fn texte(wert: &mut Value, tun: &mut impl FnMut(&str) -> Ergebnis<String>) -> Ergebnis<()> {
    match wert {
        Value::String(s) => *s = tun(s)?,
        Value::Array(l) => l.iter_mut().try_for_each(|w| texte(w, tun))?,
        Value::Object(o) => {
            let roh = o.get("type").is_some_and(|t| t == "base64");
            for (_, w) in o.iter_mut().filter(|(n, _)| !["type", "id", "tool_use_id", "role", "media_type", "session_id", "request_id", "uuid"].contains(&n.as_str()) && !(roh && *n == "data")) {
                texte(w, tun)?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// Ersetzt einen Ordner am Anfang von Pfaden, mit beiden Arten von Strichen.
fn umleiten(text: &str, von: &Path, nach: &str) -> String {
    let von = von.to_string_lossy();
    text.replace(&*von, nach).replace(&von.replace('\\', "/"), &nach.replace('\\', "/"))
}

/// Liegt `pfad` in `ordner`? Relative Pfade zählen ab dort.
pub fn liegt_in(ordner: &Path, pfad: &str) -> bool {
    let mut voll = PathBuf::new();
    for teil in ordner.join(pfad).components() {
        match teil {
            Component::ParentDir => _ = voll.pop(),
            Component::CurDir => {}
            t => voll.push(t),
        }
    }
    let klein = |p: &Path| PathBuf::from(p.to_string_lossy().replace('/', "\\").to_lowercase());
    if cfg!(windows) { klein(&voll).starts_with(klein(ordner)) } else { voll.starts_with(ordner) }
}

/// Bleibt dieses Werkzeug in der Kopie?
fn erlaubt(ordner: &Path, name: &str, eingabe: &Value) -> bool {
    let feld = |n: &str| eingabe.get(n).and_then(Value::as_str);
    let muster = feld("pattern").filter(|_| name == "Glob").into_iter().chain(feld("glob")).all(|m| !m.contains("..") && !m.contains(':') && !m.starts_with(['/', '\\', '~']) || liegt_in(ordner, m.split('*').next().unwrap_or(m)));
    WERKZEUGE.contains(&name) && muster && ["file_path", "path", "notebook_path"].iter().filter_map(|n| feld(n)).all(|p| !p.starts_with('~') && liegt_in(ordner, p))
}

/// Wo in einer Zeile steht, was Claude dem Nutzer schreibt.
fn worte(z: &Value) -> Vec<String> {
    match z["type"].as_str() {
        Some("stream_event") => vec!["/event/delta/text".into(), "/event/content_block/text".into()],
        Some("assistant") => (0..z["message"]["content"].as_array().map_or(0, Vec::len)).map(|i| format!("/message/content/{i}/text")).collect(),
        Some("result") => vec!["/result".into()],
        _ => vec![],
    }
}

impl Leitung {
    pub fn hinaus(&mut self, zeile: &str, kopie: &mut Kopie) -> Ergebnis<String> {
        let mut z: Value = serde_json::from_str(zeile).map_err(|_| "Diese Nachricht kann Texwell nicht prüfen.")?;
        let (ordner, projekt) = (kopie.ordner.to_string_lossy().into_owned(), kopie.projekt.clone());
        let heim = std::env::var_os("USERPROFILE").map(PathBuf::from).filter(|h| h.components().count() > 1);
        let mut zu = |t: &str| {
            let t = umleiten(t, &projekt, &ordner);
            kopie.zensor.zu(&heim.iter().fold(t, |t, h| umleiten(&t, h, "~")))
        };
        match z["type"].as_str() {
            Some("control_request") => {
                let r = &z["request"];
                let modus = r["subtype"] != "set_permission_mode" || r["mode"].as_str().is_some_and(|m| MODI.contains(&m));
                if !r["subtype"].as_str().is_some_and(|s| STEUERN.contains(&s)) || !modus {
                    return Err("Das ist für Claude gesperrt.".into());
                }
            }
            Some("control_response") => {
                let a = &mut z["response"];
                let id = a["request_id"].as_str().unwrap_or_default().to_owned();
                let frage = self.fragen.remove(&id);
                if a["response"]["behavior"] == "allow" {
                    let (name, mut eingabe, vorschlaege) = frage.ok_or("Diese Rückfrage gibt es nicht mehr.")?;
                    let mut antwort = json!({ "behavior": "allow" });
                    if name == "AskUserQuestion" {
                        let mut werte = json!({});
                        // Die Fragen selbst müssen so heißen, wie Claude sie gestellt hat.
                        for (frage, wert) in a["response"]["updatedInput"]["answers"].as_object().into_iter().flatten() {
                            let mut wert = wert.clone();
                            texte(&mut wert, &mut zu)?;
                            werte[zu(frage)?] = wert;
                        }
                        eingabe["answers"] = werte;
                    }
                    if a["response"].get("updatedPermissions").is_some() {
                        // Weitere Ordner gibt es nie, auch nicht auf Vorschlag.
                        let gut = |v: &&Value| v["type"] == "addRules" || (v["type"] == "setMode" && v["mode"] == "acceptEdits");
                        let liste = vorschlaege.as_array().into_iter().flatten().filter(gut).map(|v| {
                            let mut v = v.clone();
                            v["destination"] = "session".into();
                            v
                        });
                        antwort["updatedPermissions"] = liste.collect();
                    }
                    antwort["updatedInput"] = eingabe;
                    a["response"] = antwort;
                } else {
                    texte(a, &mut zu)?;
                }
            }
            Some("user") => {
                let inhalt = &mut z["message"]["content"];
                for b in inhalt.as_array().ok_or("Diese Nachricht kann Texwell nicht prüfen.")?.iter().filter_map(|b| b["text"].as_str()) {
                    let befehl = b.trim_start().strip_prefix('/').and_then(|r| r.split(char::is_whitespace).next()).filter(|b| !b.is_empty());
                    if befehl.is_some_and(|b| b.chars().all(|c| c.is_ascii_alphanumeric() || "-_:".contains(c)) && !BEFEHLE.contains(&b)) {
                        return Err(format!("Den Befehl „/{}“ gibt es in Texwell nicht.", befehl.unwrap_or_default()));
                    }
                }
                texte(inhalt, &mut zu)?;
            }
            _ => return Err("Diese Nachricht kennt Texwell nicht.".into()),
        }
        Ok(z.to_string())
    }

    pub fn herein(&mut self, zeile: &str, kopie: &Kopie) -> Herein {
        let Ok(mut z) = serde_json::from_str::<Value>(zeile) else { return Herein::Zeile(String::new()) };
        let ordner = &kopie.ordner;
        match z["type"].as_str() {
            Some("system") if z["subtype"] == "init" => {
                let fremd = z["tools"].as_array().into_iter().flatten().filter_map(Value::as_str).find(|t| !WERKZEUGE.contains(t));
                let server = z["mcp_servers"].as_array().is_some_and(|s| !s.is_empty());
                if let Some(name) = fremd.or(server.then_some("fremder Server")) {
                    return Herein::Halt(format!("Claude Code hat mehr Rechte bekommen, als Texwell erlaubt ({name}). Texwell hat es deshalb beendet."));
                }
            }
            Some("assistant") => {
                for b in z["message"]["content"].as_array().into_iter().flatten().filter(|b| b["type"] == "tool_use") {
                    if !erlaubt(ordner, b["name"].as_str().unwrap_or_default(), &b["input"]) {
                        self.verdacht.insert(b["id"].as_str().unwrap_or_default().into());
                    }
                }
            }
            Some("user") => {
                let inhalt = z["message"]["content"].as_array();
                let durch = inhalt.into_iter().flatten().any(|b| b["type"] == "tool_result" && b["is_error"] != true && b["tool_use_id"].as_str().is_some_and(|i| self.verdacht.contains(i)));
                if durch {
                    return Herein::Halt("Claude hat auf etwas außerhalb seiner Kopie zugegriffen. Texwell hat es sofort beendet. Bitte melde das, die Sperre von Claude Code greift nicht mehr.".into());
                }
            }
            Some("control_request") if z["request"]["subtype"] == "can_use_tool" => {
                let r = &z["request"];
                let (id, name) = (z["request_id"].as_str().unwrap_or_default().to_owned(), r["tool_name"].as_str().unwrap_or_default().to_owned());
                if !erlaubt(ordner, &name, &r["input"]) {
                    let nein = json!({ "behavior": "deny", "message": "Außerhalb dieses Ordners ist alles gesperrt. Frag nicht danach, es lässt sich nicht freigeben." });
                    return Herein::Antwort(json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": nein } }).to_string());
                }
                self.fragen.insert(id, (name, r["input"].clone(), r["permission_suggestions"].clone()));
            }
            Some("stream_event") => {
                let e = &mut z["event"];
                if e["type"] == "content_block_start" {
                    self.rest.clear();
                }
                if e["delta"]["type"] == "text_delta" {
                    let text = std::mem::take(&mut self.rest) + e["delta"]["text"].as_str().unwrap_or_default();
                    let ab = kopie.zensor.unfertig(&text);
                    self.rest = text[ab..].into();
                    e["delta"]["text"] = text[..ab].into();
                }
            }
            _ => {}
        }
        let projekt = kopie.projekt.to_string_lossy();
        // In Claudes eigenen Worten zeigt der Chat, was Claude nicht weiß. Alles andere braucht den echten Text.
        let worte: Vec<(String, String)> = worte(&z).into_iter().filter_map(|p| Some((z.pointer(&p)?.as_str()?.to_owned(), p))).map(|(t, p)| (p, umleiten(&kopie.zensor.zeigen(&t), ordner, &projekt))).collect();
        let _ = texte(&mut z, &mut |t| Ok(umleiten(&kopie.zensor.auf(t), ordner, &projekt)));
        for (p, t) in worte {
            if let Some(w) = z.pointer_mut(&p) {
                *w = t.into();
            }
        }
        Herein::Zeile(z.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::privat::Merkzettel;

    fn aufbau() -> (tempfile::TempDir, Kopie) {
        let t = tempfile::tempdir().unwrap();
        let p = t.path().join("Projekt Geheim");
        std::fs::create_dir(&p).unwrap();
        std::fs::write(p.join("main.tex"), "\\private{Erika Geheim}").unwrap();
        let mut k = Kopie::neu(&p, &t.path().join("ws"), Merkzettel::default()).unwrap();
        k.stellen().unwrap();
        (t, k)
    }
    fn zeile(h: Herein) -> Value {
        match h {
            Herein::Zeile(z) => serde_json::from_str(&z).unwrap(),
            Herein::Antwort(z) => panic!("Antwort {z}"),
            Herein::Halt(z) => panic!("Halt {z}"),
        }
    }

    #[test]
    fn hinaus_ohne_namen() {
        let (_t, mut k) = aufbau();
        let pfad = k.projekt.join("main.tex").to_string_lossy().into_owned();
        let z = json!({ "type": "user", "message": { "role": "user", "content": [
            { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "Geheim" } },
            { "type": "document", "title": "Geheim.txt", "source": { "type": "text", "media_type": "text/plain", "data": "Erika  Geheim" } },
            { "type": "text", "text": format!("Was macht geheim in {pfad}?") }] } });
        let aus: Value = serde_json::from_str(&Leitung::default().hinaus(&z.to_string(), &mut k).unwrap()).unwrap();
        let c = &aus["message"]["content"];
        assert_eq!(c[0], z["message"]["content"][0]);
        assert!(!format!("{}{}", c[1], c[2]).to_lowercase().contains("geheim"), "{c}");
        assert!(c[2]["text"].as_str().unwrap().contains("\\ws\\projekt\\main.tex"), "{c}");
        assert!(k.zensor.auf(c[1]["source"]["data"].as_str().unwrap()).contains("Erika  Geheim"));
    }

    #[test]
    fn befehle_und_steuerung_gesperrt() {
        let (_t, mut k) = aufbau();
        let mut l = Leitung::default();
        let mut text = |t: &str| l.hinaus(&json!({ "type": "user", "message": { "content": [{ "type": "text", "text": t }] } }).to_string(), &mut k);
        assert!(text("/add-dir C:\\").is_err() && text(" \n/add-dir C:\\").is_err() && text("/permissions").is_err() && text("/plugin:x").is_err());
        assert!(text("/compact").is_ok() && text("/ oder \\").is_ok() && text("/a/b ist ein Pfad").is_ok());
        let mut steuern = |r: Value| Leitung::default().hinaus(&json!({ "type": "control_request", "request": r }).to_string(), &mut k).is_ok();
        assert!(steuern(json!({ "subtype": "set_permission_mode", "mode": "plan" })) && steuern(json!({ "subtype": "interrupt" })));
        assert!(!steuern(json!({ "subtype": "set_permission_mode", "mode": "bypassPermissions" })) && !steuern(json!({ "subtype": "mcp_set_servers" })));
        assert!(Leitung::default().hinaus("{\"type\":\"anderes\"}", &mut k).is_err() && Leitung::default().hinaus("kaputt", &mut k).is_err());
    }

    #[test]
    fn herein_mit_namen_und_pfaden() {
        let (_t, mut k) = aufbau();
        let mut l = Leitung::default();
        let datei = k.ordner.join("main.tex").to_string_lossy().into_owned();
        let eingabe = json!({ "file_path": datei, "new_string": "PrivatAAer" });
        let frage = json!({ "type": "control_request", "request_id": "r", "request": { "subtype": "can_use_tool", "tool_name": "Edit", "input": eingabe,
            "permission_suggestions": [{ "type": "addDirectories", "directories": ["C:\\"] }, { "type": "setMode", "mode": "acceptEdits" }, { "type": "setMode", "mode": "bypassPermissions" }] } });
        let da = zeile(l.herein(&frage.to_string(), &k));
        assert_eq!(da["request"]["input"]["new_string"], "Erika Geheimer");
        assert_eq!(da["request"]["input"]["file_path"], k.projekt.join("main.tex").to_string_lossy().as_ref());
        let ja = json!({ "type": "control_response", "response": { "subtype": "success", "request_id": "r", "response": { "behavior": "allow", "updatedInput": da["request"]["input"], "updatedPermissions": [1] } } });
        let aus: Value = serde_json::from_str(&l.hinaus(&ja.to_string(), &mut k).unwrap()).unwrap();
        let r = &aus["response"]["response"];
        assert_eq!(r["updatedInput"], eingabe, "genau das, was Claude geschickt hat");
        assert_eq!(r["updatedPermissions"], json!([{ "type": "setMode", "mode": "acceptEdits", "destination": "session" }]));
        assert!(l.hinaus(&ja.to_string(), &mut k).is_err(), "nur einmal");
    }

    #[test]
    fn antworten_auf_fragen() {
        let (_t, mut k) = aufbau();
        let mut l = Leitung::default();
        let frage = json!({ "type": "control_request", "request_id": "r", "request": { "subtype": "can_use_tool", "tool_name": "AskUserQuestion", "input": { "questions": [{ "question": "Wer ist PrivatAA?" }] } } });
        zeile(l.herein(&frage.to_string(), &k));
        let ja = json!({ "type": "control_response", "response": { "request_id": "r", "response": { "behavior": "allow", "updatedInput": { "answers": { "Wer ist Erika Geheim?": "Frau Geheim" } } } } });
        let aus: Value = serde_json::from_str(&l.hinaus(&ja.to_string(), &mut k).unwrap()).unwrap();
        let wer = &aus["response"]["response"]["updatedInput"]["answers"]["Wer ist PrivatAA?"];
        assert!(wer.as_str().is_some_and(|w| w.starts_with("Frau Privat")), "{aus}");
    }

    #[test]
    fn ausbrechen_wird_bemerkt() {
        let (t, k) = aufbau();
        let o = k.ordner.to_string_lossy().into_owned();
        let draussen = t.path().join("ws").join("projekt2/x").to_string_lossy().into_owned();
        for (name, eingabe) in [
            ("Read", json!({ "file_path": draussen })), ("Read", json!({ "file_path": "../x" })), ("Read", json!({ "file_path": format!("{o}/../x") })), ("Read", json!({ "file_path": "~/x" })),
            ("Glob", json!({ "pattern": "../**" })), ("Glob", json!({ "pattern": "C:/**" })), ("Grep", json!({ "pattern": "a", "path": ".." })), ("Grep", json!({ "pattern": "a", "glob": "../*" })), ("Bash", json!({ "command": "dir" })),
        ] {
            let mut l = Leitung::default();
            let frage = json!({ "type": "control_request", "request_id": "r", "request": { "subtype": "can_use_tool", "tool_name": name, "input": eingabe } });
            assert!(matches!(l.herein(&frage.to_string(), &k), Herein::Antwort(a) if a.contains("deny")), "{frage}");
            zeile(l.herein(&json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": "w", "name": name, "input": eingabe }] } }).to_string(), &k));
            let ergebnis = |f: bool| json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": "w", "content": "x", "is_error": f }] } }).to_string();
            zeile(l.herein(&ergebnis(true), &k));
            assert!(matches!(l.herein(&ergebnis(false), &k), Herein::Halt(_)), "{name} {eingabe}");
        }
        for (name, eingabe) in [("Read", json!({ "file_path": format!("{o}\\main.tex") })), ("Read", json!({ "file_path": "main.tex" })), ("Glob", json!({ "pattern": "**/*.tex" })), ("Glob", json!({ "pattern": format!("{o}/**") })), ("Grep", json!({ "pattern": "\\.\\./x:" })), ("TodoWrite", json!({}))] {
            assert!(erlaubt(&k.ordner, name, &eingabe), "{name} {eingabe}");
        }
        let init = |w: &str| json!({ "type": "system", "subtype": "init", "tools": ["Read", w], "mcp_servers": [] }).to_string();
        assert!(matches!(Leitung::default().herein(&init("Bash"), &k), Herein::Halt(_)));
        zeile(Leitung::default().herein(&init("Edit"), &k));
    }

    #[test]
    fn platzhalter_ueber_stuecke_verteilt() {
        let (_t, k) = aufbau();
        let mut l = Leitung::default();
        let mut alles = String::new();
        for s in ["Hallo Pri", "vat", "A", "A, Privat", "recht"] {
            let z = zeile(l.herein(&json!({ "type": "stream_event", "event": { "type": "content_block_delta", "delta": { "type": "text_delta", "text": s } } }).to_string(), &k));
            alles += z["event"]["delta"]["text"].as_str().unwrap();
        }
        assert_eq!(alles, "Hallo \u{e000}PrivatAA\u{e001}Erika Geheim\u{e002}, Privatrecht");
        let satz = json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": "\u{e001}PrivatAA" }, { "type": "tool_use", "name": "Write", "input": { "content": "PrivatAA" } }] } });
        let c = zeile(l.herein(&satz.to_string(), &k))["message"]["content"].clone();
        assert_eq!((&c[0]["text"], &c[1]["input"]["content"]), (&json!("\u{e000}PrivatAA\u{e001}Erika Geheim\u{e002}"), &json!("Erika Geheim")), "Änderungen bleiben reiner Text");
    }
}
