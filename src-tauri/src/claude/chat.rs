//! Claude Code als Chat: das unveränderte Programm im Modus „-p“, mit JSON-Zeilen in beide Richtungen.
//! Es läuft in der zensierten Kopie (Modul `privat`), ohne Programme starten zu können. Jede Zeile geht durch `Leitung`.

use super::{abo_erzwingen, programm};
use crate::{
    dateien::{Ergebnis, befehle::Offen, fehler},
    einstellungen::{Sperre, claude_erlaubt},
    kompilieren::prozess::{job::Job, ohne_fenster},
    privat::{
        Tresor,
        leitung::{Herein, Leitung, WERKZEUGE},
    },
};
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{ChildStdin, Command, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{
    AppHandle, Manager, State,
    ipc::Channel,
};

struct Laufend {
    /// Eigene Sperre: Klemmt die Eingabe, lässt sich Claude trotzdem beenden.
    eingabe: Arc<Mutex<ChildStdin>>,
    job: Arc<Job>,
}

#[derive(Default)]
pub struct Chat {
    laufend: Mutex<Option<Laufend>>,
    leitung: Arc<Mutex<Leitung>>,
}

/// Ab dieser Fassung kennt Claude Code die Sperre. Eine ältere würde sie stillschweigend übergehen.
const MINDESTENS: [u32; 3] = [2, 1, 314];
/// Lesen und Schreiben außerhalb der Kopie ist unmöglich, auch auf Nachfrage.
const SPERRE: &str = r#"{"permissions":{"blockReadsOutsideWorkingDirectories":true,"blockWritesOutsideWorkingDirectories":true}}"#;
const HINWEIS: &str = "Du arbeitest in Texwell, einem LaTeX-Editor, an einer Kopie des Projekts. Texwell überträgt deine Änderungen ins Original. \
Persönliche Angaben sind durch Platzhalter aus einem Wort und zwei Großbuchstaben ersetzt, etwa PrivatAA. Jeder steht für genau eine Angabe. Übernimm sie Zeichen für Zeichen und frag nicht, wofür sie stehen: Der Nutzer sieht die echten Angaben. \
Graue oder leere Bilder und PDFs hat der Nutzer nicht freigegeben. Ändere sie nicht. \
Programme kannst du nicht starten und nichts außerhalb dieses Ordners lesen. Texwell setzt das Dokument nach deiner Antwort selbst neu. Danach liegen PDF und Meldungen als .pdf und .log neben der Hauptdatei. \
Gibt es eine CLAUDE.md, lies sie zuerst.";

/// Liest die Nummer aus `2.1.358 (Claude Code)`.
fn neu_genug(ausgabe: &str) -> bool {
    let zahlen: Vec<u32> = ausgabe.split_whitespace().next().unwrap_or_default().split('.').map_while(|z| z.parse().ok()).collect();
    zahlen.len() == 3 && zahlen[..] >= MINDESTENS[..]
}

fn fassung_pruefen() -> Ergebnis<()> {
    let mut befehl = Command::new(programm());
    befehl.arg("--version");
    ohne_fenster(&mut befehl);
    let aus = befehl.output().map_err(|e| fehler("Claude Code ließ sich nicht starten", e))?;
    if neu_genug(&String::from_utf8_lossy(&aus.stdout)) { Ok(()) } else { Err("Dein Claude Code ist zu alt, um es sicher auf ein Projekt zu begrenzen. Aktualisiere es in PowerShell mit „claude update“.".into()) }
}

fn zeile_schreiben(eingabe: &Mutex<ChildStdin>, zeile: &str) -> Ergebnis<()> {
    let mut eingabe = eingabe.lock().unwrap();
    writeln!(eingabe, "{zeile}").and_then(|_| eingabe.flush()).map_err(|e| fehler("Claude antwortet nicht", e))
}

/// Startet Claude Code in der Kopie. Endet es, kommt als letzte Zeile `{"type":"texwell_ende","fehler":…}`.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn claude_chat_starten(
    app: AppHandle,
    offen: State<Offen>,
    chat: State<Chat>,
    sperre: State<Sperre>,
    tresor: State<Tresor>,
    projekt: String,
    fortsetzen: Option<String>,
    ausgabe: Channel<String>,
) -> Ergebnis<()> {
    let wurzel = offen.projekt(&projekt)?;
    fassung_pruefen()?;
    let mut platz = chat.laufend.lock().unwrap();
    // Erst mit der Sperre prüfen: Wird die Zustimmung gerade zurückgenommen, beendet das auch diesen Start.
    claude_erlaubt(&app, &sperre, &projekt)?;
    if let Some(alt) = platz.take() {
        alt.job.beenden();
    }
    *chat.leitung.lock().unwrap() = Leitung::default();
    let mut befehl = Command::new(programm());
    befehl
        .args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages"])
        // Eigene Einstellungen, Programme und Server des Nutzers laden hier nicht. Sie könnten die Sperre umgehen.
        .args(["--permission-prompt-tool", "stdio", "--safe-mode", "--strict-mcp-config", "--settings", SPERRE])
        .args(["--tools", &WERKZEUGE.join(","), "--append-system-prompt", HINWEIS]);
    if let Some(id) = fortsetzen {
        befehl.args(["--resume", &id]);
    }
    befehl.current_dir(tresor.ordner(&app, &wurzel)?).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    abo_erzwingen(|name| {
        befehl.env_remove(name);
    });
    ohne_fenster(&mut befehl);
    let mut kind = befehl.spawn().map_err(|e| fehler("Claude Code ließ sich nicht starten", e))?;
    let job = match Job::neu(&kind, true) {
        Ok(job) => Arc::new(job),
        Err(e) => {
            let _ = kind.kill();
            return Err(fehler("Claude Code ließ sich nicht starten", e));
        }
    };
    let (Some(eingabe), Some(aus), Some(mut fehlerkanal)) = (kind.stdin.take(), kind.stdout.take(), kind.stderr.take()) else {
        return Err("Claude Code ließ sich nicht starten.".into());
    };
    let eingabe = Arc::new(Mutex::new(eingabe));
    let meldungen = std::thread::spawn(move || {
        let mut text = Vec::new();
        let _ = fehlerkanal.read_to_end(&mut text);
        String::from_utf8_lossy(&text[text.len().saturating_sub(2000)..]).trim().to_owned()
    });
    let (leitung, antwort, notaus) = (chat.leitung.clone(), eingabe.clone(), job.clone());
    std::thread::spawn(move || {
        let mut leser = BufReader::new(aus);
        let mut roh = Vec::new();
        let mut grund = None;
        while matches!(leser.read_until(b'\n', &mut roh), Ok(1..)) {
            let herein = match app.state::<Tresor>().sperren().as_ref().filter(|k| k.projekt == wurzel) {
                Some(k) => leitung.lock().unwrap().herein(&String::from_utf8_lossy(&roh), k),
                None => Herein::Halt("Das Projekt ist nicht mehr geöffnet.".into()),
            };
            roh.clear();
            match herein {
                Herein::Zeile(z) => _ = ausgabe.send(z),
                Herein::Antwort(z) => _ = zeile_schreiben(&antwort, &z),
                Herein::Halt(warum) => {
                    notaus.beenden();
                    grund = Some(warum);
                    break;
                }
            }
        }
        let _ = kind.wait();
        let meldung = meldungen.join().unwrap_or_default();
        let ende = serde_json::json!({ "type": "texwell_ende", "fehler": grund.unwrap_or(meldung) });
        let _ = ausgabe.send(ende.to_string());
    });
    *platz = Some(Laufend { eingabe, job });
    Ok(())
}

/// Schickt eine Zeile an Claude. Hier geht alles durch den Zensor, es gibt keinen anderen Weg.
#[tauri::command(async)]
pub fn claude_chat_senden(chat: State<Chat>, tresor: State<Tresor>, zeile: String) -> Ergebnis<()> {
    let eingabe = chat.laufend.lock().unwrap().as_ref().map(|l| l.eingabe.clone()).ok_or("Claude läuft nicht.")?;
    let zeile = {
        let mut platz = tresor.sperren();
        let kopie = platz.as_mut().ok_or("Es gibt noch keine Kopie für Claude.")?;
        if !zeile.starts_with("{\"type\":\"control_") {
            if !kopie.gestellt {
                return Err("Die Kopie für Claude ist nicht vollständig. Deshalb geht nichts hinaus.".into());
            }
            // Was seit der letzten Nachricht privat wurde, zählt schon für diese.
            kopie.lernen()?;
        }
        chat.leitung.lock().unwrap().hinaus(&zeile, kopie)?
    };
    zeile_schreiben(&eingabe, &zeile)
}

#[tauri::command(async)]
pub fn claude_chat_beenden(chat: State<Chat>) {
    if let Some(l) = chat.laufend.lock().unwrap().take() {
        l.job.beenden();
    }
}

/// Kopfzeilen dürfen nur ASCII enthalten. Umlaute kommen deshalb wie in einer Adresse, als %C3%BC.
pub fn entschluesseln(name: &str) -> String {
    let mut aus = Vec::new();
    let mut rest = name.as_bytes();
    while let [erstes, weiter @ ..] = rest {
        let zeichen = weiter.get(..2).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        match (erstes, zeichen) {
            (b'%', Some(z)) => {
                aus.push(z);
                rest = &weiter[2..];
            }
            _ => {
                aus.push(*erstes);
                rest = weiter;
            }
        }
    }
    String::from_utf8_lossy(&aus).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_mit_neuem_claude() {
        for (text, gut) in [("2.1.358 (Claude Code)", true), ("2.1.314", true), ("2.1.313 (Claude Code)", false), ("3.0.0", true), ("2.1", false), ("", false)] {
            assert_eq!(neu_genug(text), gut, "{text}");
        }
    }

    #[test]
    fn namen_mit_umlauten() {
        assert_eq!(entschluesseln("Pr%C3%BCfung%20100%25.docx"), "Prüfung 100%.docx");
        assert_eq!(entschluesseln("a%zz%4"), "a%zz%4");
    }
}
