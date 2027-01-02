# Hier geht es weiter

Übergabe an Claude Code in VS Code. Zuerst lesen, nach jedem Arbeitsschritt anpassen, Erledigtes löschen.

## Wo wir stehen (29.12.2026)

Meilenstein 1 bis 7 sind gebaut, Zotero ausgenommen (Wunsch des Nutzers). Alles liegt auf `main`, auch auf GitHub. Die automatischen Prüfungen sind auf dem PC des Nutzers bestanden, auch die echte App mit echtem TeX Live. Der Nutzer hat Meilenstein 2 ausprobiert und Nachträge gewünscht: schnelleres Kompilieren, Vorschau für Bilder und CSV, Pfade im Text, PDF herunterladen, Terminal ohne eigene Farben. Danach kamen dazu: Gliederung über eingebundene Dateien, Startseite mit Vorlagen und Arbeitsordner, Claude als Chat in einer Ebene oben rechts, Zeichnen für SVG und PDF, neue Kopfleiste, Statusleiste mit Fortschritt, Suche bei Dateien und im PDF, größeres Suchfeld im Editor. Zuletzt: drei Punkte im Dateibaum, Speichern von Hand beim Zeichnen, Größe der App mit Strg und Plus oder Minus, PDF-Leiste in der Reiterzeile, Kompilierstand und Standort unten links. Danach: Zuschneiden für PDF, PNG und JPEG, Seiten weglassen, mehrseitige PDFs direkt bearbeiten, Kopie und Export, Hinweise unten rechts. Meilenstein 3 (Historie mit Ästen, Vergleich, Ersetzen im Projekt) ist ebenfalls fertig, dazu Meilenstein 4 (Rechtschreibung und Grammatik mit LTeX+) und 5 (Claude: Stände, Vergleich, Zurücksetzen). Zuletzt 6 und 7: Git mit Commit, Push, Pull und Konflikten, ZIP-Import und -Export, Formatieren mit Strg+Alt+F, Einstellungen auf der Startseite, gemerkte Ordner, weniger falsche Funde, „Hier ignorieren“, Speicherzeichen oben, Zoom zur Maus im PDF. Version 0.7.0. Danach: Kompilieren in Schreibpausen und schneller (gespeicherter Vorspann, ein Durchgang ohne latexmk). Dann: Commit-Graph im Git-Reiter und Übersicht im Editor (Linien, Klammerfarben, Einklappen). Zuletzt: keine Titelleiste von Windows, Argumente untereinander, Diagramme hängen nur an ihren eigenen Dateien, Claude-Fenster passt sich dem Inhalt an. Dann: Projekte mit der Hauptdatei im Unterordner kompilieren, Meldungen führen zur genauen Ursache, kleine Fehler halten das PDF nicht auf. Zuletzt: neue Startseite mit Vorschau, neues Projekt in zwei Schritten, Layouts von Hand oder mit Claude. Dazu: Claude erst nach Zustimmung, PDF im eigenen Fenster, Claude als Reiter, Word-Dateien als Projekt. Dann: Vorlagen aus einem Projekt ableiten, durchsehen und mit Claude ändern, „Importieren“ auf der Startseite. Zuletzt: Kapitel dabei wählen, ganzen Stand als Vorlage speichern, Installer unter Releases. Dann: Projekt „Erste Schritte“ für die leere Startseite. Zuletzt: Privatmodus, Claude arbeitet nur noch in einer zensierten Kopie. Dann: eine Liste mit 17 Wünschen (ENTSCHEIDUNGEN, 02.01.2027), darunter einstellbares Speichern, mehrere Fenster, Nummern in der Gliederung, Dimmer. Zuletzt: `\private` in jedem Projekt, Schloss im Editor, Gliederung springt im PDF. Danach: Sprachprüfung mit dem Wörterbuch von Windows und eigenen Regeln, Akzentfarben, Themes mit gleichem Kontrast, Trennwände und Reiter in Git und Historie. Alles ist gebaut, aber von ihm noch nicht geprüft.

## Als Erstes

1. Mit dem Nutzer docs/TESTLISTE.md durchgehen und Fehler beheben. Besonders wichtig:
   - **Blockiger Hintergrund:** Hilft das neue Standard-Theme oder „Neutral“? Wenn nicht, die Grafikbeschleunigung von WebView2 als Ursache prüfen.
   - **Claude als Chat:** Das Terminal ist weg. Fehlt etwas, das nur dort ging? Vorbehalte stehen in ENTSCHEIDUNGEN.md.
2. Weitere Wünsche des Nutzers umsetzen, sie sind angekündigt. Danach Version 1.0.0.
3. Die Tests auf GitHub sind ausgesetzt, den Installer baut nur der PC (Wunsch des Nutzers).

## Noch offen

- Sprachprüfung: Auf dem PC des Nutzers hat Windows kein englisches Wörterbuch, dort zählt für Englisch nur LTeX+. Eigene Regeln gibt es nur für Deutsch. Sechs lange Kapitel auf einmal brauchten rund 60 s, ein Bericht 20 s.
- Unter Releases liegt noch der alte Installer. Einen neuen von hier hochzuladen braucht `gh` oder eine Anmeldung, das hat der Nutzer noch nicht entschieden.
- Privatmodus: Mit echtem Claude an einem erfundenen Projekt geprüft, nicht an einem großen des Nutzers. Das PDF für Claude zeichnet dort alle Diagramme neu und kommt deshalb später. Claude bekommt Programme wie `latexmk` nie.
- PDF-Fenster: Mit zwei echten Bildschirmen und verschiedener Skalierung nicht ausprobiert, der PC hatte beim Test nur einen. Die Rechnung dazu ist getestet.
- Vorlagen ableiten: Ausprobiert an zwei Projekten des Nutzers. Deckblätter, die ein eigener Befehl mit Argumenten erzeugt, sind nicht erprobt. Dort kann ein Name stehen bleiben, die Durchsicht zeigt ihn.
- Editor: Bilder per Strg+V oder Hineinziehen in den Text einfügen steht in den Anforderungen, fehlt aber noch.
- Git: Die Anmeldung bei GitHub und ein Push dorthin sind nicht ausprobiert, nur gegen ein lokales Repository.
- Zeichnen: Es fehlen Ausrichten und Einrasten, das Bearbeiten einzelner Kurvenpunkte und mehrzeiliger Text. Nur auf Wunsch.
- Links ins Internet im PDF sind nicht anklickbar.
- BibTeX verträgt bei `\include` keine Leerzeichen im Pfad. Texwell erklärt das nur.

## Gut zu wissen

- Der PC des Nutzers ist eingerichtet: Node und Rust über winget, Build Tools waren da. Neue Terminals finden beides erst nach einem Neustart von VS Code.
- Tempo beim Kompilieren messen: `dauer_mit_vielen_diagrammen` in `kompilieren/tests.rs`, nur mit einer Kopie.
- Vitest braucht den Laufwerksbuchstaben groß geschrieben (`S:\…`), sonst findet es seine Tests nicht.
- Die Rust-Tests kompilieren mit echtem TeX Live, wenn eines da ist. Einrichtung und Nachladen testet `einrichten_und_paket_nachladen`, Aufruf steht über dem Test. Nie auf das TeX Live des Nutzers richten, der Test verändert es.
- Zum Prüfen der echten App auf dem PC mit eigener Kennung bauen: `npm run tauri build -- --no-bundle --config '{"identifier":"de.texwell.probe"}'`. So bleiben die Einstellungen des Nutzers unberührt. In den Einstellungen der Probe `anleitung` setzen, sonst legt sie „Erste Schritte“ in seinen Arbeitsordner.
- Beim Starten von Texwell aus Claude Code heraus alle Variablen mit `CLAUDE` am Anfang entfernen, sonst hält sich das gestartete Claude für eine Untersitzung.
- LTeX+ laden und starten testet `ltex_laden_und_pruefen` in `sprache/mod.rs`, Aufruf steht über dem Test.
- Das Repository ist öffentlich: keine Zugangsdaten und keine privaten Texte einchecken.
