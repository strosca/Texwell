//! Historie: Stände des ganzen Projekts, außerhalb des Projektordners und unabhängig von Git.
//! Inhalte liegen nach ihrer Prüfsumme benannt nur einmal da. Welche zu einem Stand gehören, steht in `historie.json`.

#[cfg(test)]
mod tests;

use crate::dateien::{Eintrag, Ergebnis, Gespeichert, alle_dateien, atomar, aufloesen, baum, befehle::Offen, bytes_speichern, fehler, stand_von};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, SystemTime},
};
use tauri::{AppHandle, Manager, State};

/// So viele Stände ohne Namen bleiben. Benannte bleiben immer.
const HOECHSTENS: usize = 50;
const MAX_DATEI: u64 = 50 * 1024 * 1024;
const MAX_PROJEKT: u64 = 2 * 1024 * 1024 * 1024;
/// Ab so vielen geänderten Wörtern lohnt sich ein eigener Stand.
const GENUG_WOERTER: usize = 20;
/// Kleinere Änderungen kommen trotzdem dazu, wenn der letzte Stand so alt ist (Millisekunden).
const EIN_TAG: u64 = 24 * 60 * 60 * 1000;
const HILFSDATEIEN: [&str; 21] = [
    ".aux", ".log", ".toc", ".lof", ".lot", ".out", ".blg", ".bcf", ".run.xml", ".fls", ".fdb_latexmk", ".synctex.gz", ".synctex", ".nav", ".snm", ".vrb", ".idx", ".ilg", ".ind",
    ".xdv", ".synctex(busy)",
];

type Dateien = BTreeMap<String, String>;

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
pub struct Inhalt {
    /// Pfad und Prüfsumme.
    dateien: Dateien,
    /// Pfad und Grund. Diese Dateien fasst Texwell beim Zurückgehen nicht an.
    ausgelassen: BTreeMap<String, String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct Stand {
    id: u64,
    /// Der Stand, auf dem dieser aufbaut. Zwei Stände mit demselben Vorgänger sind zwei Äste.
    eltern: Option<u64>,
    /// Millisekunden seit 1970.
    zeit: u64,
    name: Option<String>,
    /// Warum er entstand, wenn es nicht einfach beim Arbeiten war.
    anlass: Option<String>,
    inhalt: Inhalt,
}

#[derive(Serialize, Deserialize, Default, Debug)]
struct Historie {
    projekt: String,
    /// Auf diesem Stand baut auf, was gerade im Ordner liegt.
    kopf: Option<u64>,
    naechste: u64,
    /// Älteste zuerst.
    staende: Vec<Stand>,
    /// Dieser Stand wird gerade gebraucht und darf nicht wegfallen.
    #[serde(skip)]
    schutz: Option<u64>,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Art {
    Neu,
    Geaendert,
    Weg,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Aenderung {
    pfad: String,
    art: Art,
}

#[derive(Serialize)]
pub struct Zeile {
    id: u64,
    eltern: Option<u64>,
    zeit: u64,
    name: Option<String>,
    anlass: Option<String>,
    /// Gegenüber dem Vorgänger. Beim ersten Stand sind alle Dateien neu.
    aenderungen: Vec<Aenderung>,
}

#[derive(Serialize)]
pub struct Uebersicht {
    kopf: Option<u64>,
    /// Neueste zuerst.
    staende: Vec<Zeile>,
    /// Was sich seit `kopf` geändert hat und noch in keinem Stand liegt.
    jetzt: Vec<Aenderung>,
    ausgelassen: BTreeMap<String, String>,
}

#[derive(Serialize, Debug, Default)]
pub struct Zurueck {
    /// Dateien, die im Papierkorb gelandet sind.
    weg: Vec<String>,
    /// Dateien, die Texwell nicht angefasst hat, weil es sie nicht sichern konnte.
    geblieben: Vec<String>,
}

/// Prüfsummen unveränderter Dateien, damit nicht jedes Mal alles gelesen wird: Größe, Änderungszeit, Prüfsumme.
type Merker = HashMap<PathBuf, (u64, SystemTime, String)>;

/// Hält die Historie zusammen: Es läuft immer nur ein Vorgang.
#[derive(Default)]
pub struct Werkbank(Mutex<Merker>);

fn summe(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn vergleichen(alt: &Inhalt, neu: &Inhalt) -> Vec<Aenderung> {
    let fehlt = |i: &Inhalt, pfad: &String| !i.dateien.contains_key(pfad) && !i.ausgelassen.contains_key(pfad);
    let mut liste: Vec<_> = neu
        .dateien
        .iter()
        .filter_map(|(pfad, hash)| match alt.dateien.get(pfad) {
            Some(h) if h == hash => None,
            Some(_) => Some((pfad, Art::Geaendert)),
            None => fehlt(alt, pfad).then_some((pfad, Art::Neu)),
        })
        .chain(alt.dateien.keys().filter(|p| fehlt(neu, p)).map(|p| (p, Art::Weg)))
        .map(|(pfad, art)| Aenderung { pfad: pfad.clone(), art })
        .collect();
    liste.sort_by_cached_key(|a| a.pfad.to_lowercase());
    liste
}

/// Wie viele Wörter dazukamen oder verschwanden. Verschobenes zählt nicht.
fn woerter_anders(alt: &str, neu: &str) -> usize {
    let mut zahl: HashMap<&str, isize> = HashMap::new();
    alt.split_whitespace().for_each(|w| *zahl.entry(w).or_default() -= 1);
    neu.split_whitespace().for_each(|w| *zahl.entry(w).or_default() += 1);
    zahl.values().map(|z| z.unsigned_abs()).sum()
}

impl Historie {
    fn stand(&self, id: u64) -> Ergebnis<&Stand> {
        self.staende.iter().find(|s| s.id == id).ok_or_else(|| "Diesen Stand gibt es nicht mehr.".into())
    }

    fn kopf(&self) -> Option<&Stand> {
        self.kopf.and_then(|id| self.stand(id).ok())
    }

    /// Löscht die ältesten Stände ohne Namen. Was auf ihnen aufbaut, hängt danach am Vorgänger.
    fn ausduennen(&mut self) {
        while self.staende.iter().filter(|s| s.name.is_none()).count() > HOECHSTENS {
            let Some(nr) = self.staende.iter().position(|s| s.name.is_none() && Some(s.id) != self.kopf && Some(s.id) != self.schutz) else { return };
            let alt = self.staende.remove(nr);
            for s in self.staende.iter_mut().filter(|s| s.eltern == Some(alt.id)) {
                s.eltern = alt.eltern;
            }
        }
    }
}

#[derive(Default, Clone)]
pub struct Wunsch {
    /// Auch bei der kleinsten Änderung einen Stand anlegen.
    pub zwang: bool,
    pub name: Option<String>,
    pub anlass: Option<String>,
}

/// Die Historie eines Projekts auf der Platte.
struct Ablage {
    ordner: PathBuf,
    projekt: PathBuf,
}

impl Ablage {
    fn neu(basis: &Path, projekt: &Path) -> Self {
        // Unter Windows ist die Schreibweise egal, deshalb klein.
        let name = summe(projekt.to_string_lossy().to_lowercase().as_bytes());
        Self { ordner: basis.join(&name[..24]), projekt: projekt.into() }
    }

    fn laden(&self) -> Ergebnis<Historie> {
        let datei = self.ordner.join("historie.json");
        let leer = || Historie { projekt: self.projekt.to_string_lossy().into(), naechste: 1, ..Default::default() };
        let bytes = match fs::read(&datei) {
            Ok(b) => b,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(leer()),
            Err(e) => return Err(fehler("Die Historie ist nicht lesbar", e)),
        };
        serde_json::from_slice(&bytes).or_else(|_| {
            // Beschädigt: alles zusammen aufheben statt überschreiben.
            let zeit = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs();
            fs::rename(&self.ordner, self.ordner.with_extension(format!("defekt-{zeit}"))).map_err(|e| fehler("Die Historie ist beschädigt", e))?;
            Ok(leer())
        })
    }

    fn objekt(&self, hash: &str) -> PathBuf {
        self.ordner.join("objekte").join(&hash[..2]).join(hash)
    }

    fn holen(&self, hash: &str) -> Ergebnis<Vec<u8>> {
        let bytes = fs::read(self.objekt(hash)).map_err(|e| fehler("Dieser Stand ist nicht mehr vollständig", e))?;
        if summe(&bytes) == hash { Ok(bytes) } else { Err("Dieser Stand ist beschädigt.".into()) }
    }

    fn ablegen(&self, hash: &str, bytes: &[u8]) -> Ergebnis<()> {
        let ziel = self.objekt(hash);
        if fs::metadata(&ziel).is_ok_and(|m| m.len() == bytes.len() as u64) {
            return Ok(());
        }
        fs::create_dir_all(ziel.parent().unwrap()).and_then(|_| atomar(&ziel, bytes)).map_err(|e| fehler("Der Stand ließ sich nicht sichern", e))
    }

    /// Erst wenn die Liste geschrieben ist, verschwindet, was niemand mehr braucht.
    fn schreiben(&self, h: &mut Historie) -> Ergebnis<()> {
        h.ausduennen();
        let json = serde_json::to_vec(h).map_err(|e| fehler("Historie", e))?;
        fs::create_dir_all(&self.ordner).and_then(|_| atomar(&self.ordner.join("historie.json"), &json)).map_err(|e| fehler("Die Historie ließ sich nicht speichern", e))?;
        let gebraucht: HashSet<&str> = h.staende.iter().flat_map(|s| s.inhalt.dateien.values().map(String::as_str)).collect();
        for fach in fs::read_dir(self.ordner.join("objekte")).into_iter().flatten().flatten() {
            for o in fs::read_dir(fach.path()).into_iter().flatten().flatten() {
                if !gebraucht.contains(o.file_name().to_string_lossy().as_ref()) {
                    let _ = fs::remove_file(o.path());
                }
            }
        }
        Ok(())
    }

    /// Was gerade im Projektordner liegt. Mit `ablegen` kommen die Inhalte gleich mit in die Historie.
    fn aufnehmen(&self, merker: &mut Merker, ablegen: bool) -> Ergebnis<Inhalt> {
        let mut pfade = Vec::new();
        alle_dateien(baum(&self.projekt)?, &mut |e: &Eintrag| {
            if e.kinder.is_none() {
                pfade.push(e.pfad.clone());
            }
        });
        let alle: HashSet<String> = pfade.iter().map(|p| p.to_lowercase()).collect();
        // Nur wenn die .tex daneben liegt. „messung.log“ kann auch eine Messung sein.
        let hilfe = |pfad: &str| {
            let klein = pfad.to_lowercase();
            HILFSDATEIEN.iter().any(|e| klein.strip_suffix(e).is_some_and(|stamm| alle.contains(&format!("{stamm}.tex"))))
        };
        let mut inhalt = Inhalt::default();
        let mut dateien = Vec::new();
        for pfad in pfade.into_iter().filter(|p| !hilfe(p)) {
            match fs::metadata(self.projekt.join(&pfad)) {
                Ok(m) if m.is_file() => dateien.push((m.len(), m.modified().unwrap_or(SystemTime::UNIX_EPOCH), pfad)),
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                _ => drop(inhalt.ausgelassen.insert(pfad, "nicht lesbar".into())),
            }
        }
        // Kleine zuerst: Wird es zu viel, fehlen die großen.
        dateien.sort();
        let mut summe_groesse = 0;
        for (groesse, zeit, pfad) in dateien {
            summe_groesse += groesse;
            if groesse > MAX_DATEI || summe_groesse > MAX_PROJEKT {
                let grund = if groesse > MAX_DATEI { "über 50 MB" } else { "Projekt über 2 GB" };
                inhalt.ausgelassen.insert(pfad, grund.into());
                continue;
            }
            let ort = self.projekt.join(&pfad);
            if let Some((g, z, hash)) = merker.get(&ort)
                && (*g, *z) == (groesse, zeit)
                && (!ablegen || self.objekt(hash).exists())
            {
                inhalt.dateien.insert(pfad, hash.clone());
                continue;
            }
            match fs::read(&ort) {
                Ok(bytes) => {
                    let hash = summe(&bytes);
                    if ablegen {
                        self.ablegen(&hash, &bytes)?;
                    }
                    // Gerade erst geändert: Ein zweites Speichern könnte dieselbe Zeit tragen.
                    if zeit.elapsed().is_ok_and(|e| e > Duration::from_secs(2)) {
                        merker.insert(ort, (groesse, zeit, hash.clone()));
                    }
                    inhalt.dateien.insert(pfad, hash);
                }
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                Err(_) => drop(inhalt.ausgelassen.insert(pfad, "nicht lesbar".into())),
            }
        }
        Ok(inhalt)
    }

    /// Ein geändertes Wort ist noch kein neuer Stand. Eine neue oder gelöschte Datei schon.
    fn genug(&self, alt: &Inhalt, neu: &Inhalt, aenderungen: &[Aenderung]) -> bool {
        let text = |i: &Inhalt, pfad: &str| self.holen(i.dateien.get(pfad)?).ok().and_then(|b| String::from_utf8(b).ok());
        let mut anders = 0;
        aenderungen.iter().any(|a| {
            let (Art::Geaendert, Some(a), Some(b)) = (a.art, text(alt, &a.pfad), text(neu, &a.pfad)) else { return true };
            anders += woerter_anders(&a, &b);
            anders >= GENUG_WOERTER
        })
    }

    /// Legt einen Stand an, wenn sich genug geändert hat. `true`, wenn einer dazukam.
    fn sichern(&self, h: &mut Historie, merker: &mut Merker, wunsch: Wunsch, zeit: u64) -> Ergebnis<bool> {
        let inhalt = self.aufnehmen(merker, true)?;
        if let Some(kopf) = h.kopf() {
            let aenderungen = vergleichen(&kopf.inhalt, &inhalt);
            if aenderungen.is_empty() {
                let namenlos = kopf.name.is_none() && kopf.anlass.is_none();
                if wunsch.name.is_some() || (namenlos && wunsch.anlass.is_some()) {
                    let id = kopf.id;
                    let stand = h.staende.iter_mut().find(|s| s.id == id).unwrap();
                    if wunsch.name.is_some() {
                        stand.name = wunsch.name;
                    } else {
                        stand.anlass = wunsch.anlass;
                    }
                    self.schreiben(h)?;
                }
                return Ok(false);
            }
            let zwang = wunsch.zwang || wunsch.name.is_some() || zeit.saturating_sub(kopf.zeit) > EIN_TAG;
            if !zwang && !self.genug(&kopf.inhalt, &inhalt, &aenderungen) {
                return Ok(false);
            }
        } else if inhalt.dateien.is_empty() {
            return Ok(false);
        }
        let id = h.naechste;
        h.naechste += 1;
        h.staende.push(Stand { id, eltern: h.kopf, zeit, name: wunsch.name, anlass: wunsch.anlass, inhalt });
        h.kopf = Some(id);
        self.schreiben(h)?;
        Ok(true)
    }

    /// Schreibt eine Datei nur, wenn auf der Platte noch das liegt, was gerade gesichert wurde.
    fn zurueckschreiben(&self, pfad: &str, bytes: &[u8], gesichert: Option<&String>) -> Ergebnis<()> {
        let ziel = aufloesen(&self.projekt, pfad)?;
        let erwartet = match fs::read(&ziel) {
            Ok(alt) if Some(&summe(&alt)) == gesichert => Some(stand_von(&alt)),
            Ok(_) => return Err(format!("„{pfad}“ hat sich gerade geändert. Versuche es noch einmal.")),
            Err(e) if e.kind() == ErrorKind::NotFound => None,
            Err(e) => return Err(fehler(&format!("„{pfad}“ ist nicht lesbar"), e)),
        };
        fs::create_dir_all(ziel.parent().unwrap()).map_err(|e| fehler("Der Ordner ließ sich nicht anlegen", e))?;
        match bytes_speichern(&ziel, bytes, erwartet.as_deref())? {
            Gespeichert::Ok { .. } => Ok(()),
            Gespeichert::Konflikt { .. } => Err(format!("„{pfad}“ hat sich gerade geändert. Versuche es noch einmal.")),
        }
    }

    /// Stellt Dateien so her wie in Stand `id`: alle oder nur die in `nur`. Vorher wird der jetzige Stand gesichert.
    fn herstellen(&self, h: &mut Historie, merker: &mut Merker, id: u64, nur: Option<&[String]>, zeit: u64, papierkorb: impl Fn(&[PathBuf]) -> Ergebnis<()>) -> Ergebnis<Zurueck> {
        let ziel = h.stand(id)?.inhalt.clone();
        h.schutz = Some(id);
        self.sichern(h, merker, Wunsch { zwang: true, ..Default::default() }, zeit)?;
        let jetzt = self.aufnehmen(merker, true)?;
        if h.kopf().is_none_or(|k| !vergleichen(&k.inhalt, &jetzt).is_empty()) {
            return Err("Im Projekt ändert sich gerade etwas. Versuche es noch einmal.".into());
        }
        let mut ergebnis = Zurueck::default();
        let mut schreiben = Vec::new();
        for a in vergleichen(&jetzt, &ziel).into_iter().filter(|a| nur.is_none_or(|n| n.contains(&a.pfad))) {
            match a.art {
                Art::Weg => ergebnis.weg.push(a.pfad),
                // Alles vorab lesen, damit ein beschädigter Stand nichts halb verändert.
                _ => {
                    self.holen(&ziel.dateien[&a.pfad])?;
                    schreiben.push(a.pfad);
                }
            }
        }
        // Was in einem der beiden Stände nicht gesichert ist, bleibt liegen.
        let betrifft = |p: &&String| nur.is_none_or(|n| n.contains(p));
        ergebnis.geblieben = ziel.ausgelassen.keys().filter(|p| jetzt.dateien.contains_key(*p)).chain(jetzt.ausgelassen.keys().filter(|p| ziel.dateien.contains_key(*p))).filter(betrifft).cloned().collect();

        // Zuerst wegräumen: Eine umbenannte Datei kann sich nur in der Groß- und Kleinschreibung unterscheiden.
        if !ergebnis.weg.is_empty() {
            let weg = ergebnis.weg.iter().map(|p| aufloesen(&self.projekt, p)).collect::<Ergebnis<Vec<_>>>()?;
            papierkorb(&weg)?;
            for w in &weg {
                // Leere Ordner bleiben sonst stehen. Volle löscht `remove_dir` nicht.
                let mut ordner = w.parent();
                while let Some(o) = ordner.filter(|o| *o != self.projekt && fs::remove_dir(o).is_ok()) {
                    ordner = o.parent();
                }
            }
        }
        for pfad in &schreiben {
            // Hilfsdateien nimmt Texwell nicht auf, sie können trotzdem da sein.
            if !jetzt.dateien.contains_key(pfad) && aufloesen(&self.projekt, pfad)?.exists() {
                ergebnis.geblieben.push(pfad.clone());
                continue;
            }
            self.zurueckschreiben(pfad, &self.holen(&ziel.dateien[pfad])?, jetzt.dateien.get(pfad))?;
        }
        if nur.is_none() {
            h.kopf = Some(id);
            self.schreiben(h)?;
        }
        Ok(ergebnis)
    }

    fn uebersicht(&self, h: &Historie, merker: &mut Merker) -> Ergebnis<Uebersicht> {
        let leer = Inhalt::default();
        let inhalt = |id: Option<u64>| id.and_then(|id| h.stand(id).ok()).map_or(&leer, |s| &s.inhalt);
        let jetzt = self.aufnehmen(merker, false)?;
        Ok(Uebersicht {
            kopf: h.kopf,
            staende: h.staende.iter().rev().map(|s| Zeile { id: s.id, eltern: s.eltern, zeit: s.zeit, name: s.name.clone(), anlass: s.anlass.clone(), aenderungen: vergleichen(inhalt(s.eltern), &s.inhalt) }).collect(),
            jetzt: vergleichen(inhalt(h.kopf), &jetzt),
            ausgelassen: jetzt.ausgelassen,
        })
    }
}

fn jetzt() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

fn mit<T>(app: &AppHandle, offen: &State<Offen>, werkbank: &State<Werkbank>, projekt: &str, tun: impl FnOnce(&Ablage, &mut Historie, &mut Merker) -> Ergebnis<T>) -> Ergebnis<T> {
    let wurzel = offen.projekt(projekt)?;
    let basis = app.path().app_local_data_dir().map_err(|e| fehler("Kein Datenordner", e))?.join("historie");
    let mut merker = werkbank.0.lock().unwrap_or_else(|e| e.into_inner());
    let ablage = Ablage::neu(&basis, &wurzel);
    let mut h = ablage.laden()?;
    tun(&ablage, &mut h, &mut merker)
}

fn wegwerfen(dateien: &[PathBuf]) -> Ergebnis<()> {
    trash::delete_all(dateien).map_err(|e| fehler("Dateien ließen sich nicht in den Papierkorb legen. Der vorige Stand ist gesichert", e))
}

fn ordentlich(text: Option<String>) -> Option<String> {
    text.map(|t| t.trim().chars().take(200).collect::<String>()).filter(|t| !t.is_empty())
}

#[tauri::command(async)]
pub fn historie_lesen(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String) -> Ergebnis<Uebersicht> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, m| a.uebersicht(h, m))
}

/// Nennt den Stand, auf dem das Projekt jetzt aufbaut, auch wenn keiner dazukam.
#[tauri::command(async)]
pub fn historie_sichern(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, zwang: bool, name: Option<String>, anlass: Option<String>) -> Ergebnis<Option<u64>> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, m| {
        a.sichern(h, m, Wunsch { zwang, name: ordentlich(name), anlass: ordentlich(anlass) }, jetzt())?;
        Ok(h.kopf)
    })
}

/// Ohne Namen gilt für den Stand wieder die Grenze von 50.
#[tauri::command(async)]
pub fn historie_benennen(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, id: u64, name: Option<String>) -> Ergebnis<()> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, _| {
        h.stand(id)?;
        h.staende.iter_mut().filter(|s| s.id == id).for_each(|s| s.name = ordentlich(name.clone()));
        a.schreiben(h)
    })
}

/// Was sich von Stand `id` bis Stand `bis` geändert hat, ohne `bis` bis jetzt.
#[tauri::command(async)]
pub fn historie_vergleich(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, id: u64, bis: Option<u64>) -> Ergebnis<Vec<Aenderung>> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, m| {
        let ziel = match bis {
            Some(bis) => h.stand(bis)?.inhalt.clone(),
            None => a.aufnehmen(m, false)?,
        };
        Ok(vergleichen(&h.stand(id)?.inhalt, &ziel))
    })
}

/// Eine Datei, wie sie in Stand `id` war.
#[tauri::command(async)]
pub fn historie_roh(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, id: u64, pfad: String) -> Ergebnis<tauri::ipc::Response> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, _| {
        let hash = h.stand(id)?.inhalt.dateien.get(&pfad).ok_or("Diese Datei gab es damals nicht.")?;
        a.holen(hash).map(tauri::ipc::Response::new)
    })
}

/// Zurück zu Stand `id`. Wer danach weiterarbeitet, beginnt dort einen neuen Ast.
#[tauri::command(async)]
pub fn historie_zurueck(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, id: u64) -> Ergebnis<Zurueck> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, m| a.herstellen(h, m, id, None, jetzt(), wegwerfen))
}

/// Holt nur einzelne Dateien zurück. Das ist eine gewöhnliche Änderung und bekommt einen eigenen Stand.
#[tauri::command(async)]
pub fn historie_dateien_zurueck(app: AppHandle, offen: State<Offen>, werkbank: State<Werkbank>, projekt: String, id: u64, pfade: Vec<String>, anlass: String) -> Ergebnis<Zurueck> {
    mit(&app, &offen, &werkbank, &projekt, |a, h, m| {
        let ergebnis = a.herstellen(h, m, id, Some(&pfade), jetzt(), wegwerfen)?;
        a.sichern(h, m, Wunsch { zwang: true, name: None, anlass: ordentlich(Some(anlass)) }, jetzt())?;
        Ok(ergebnis)
    })
}
