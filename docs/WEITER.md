# Hier geht es weiter

Übergabe an Claude Code in VS Code. Zuerst lesen, nach jedem Arbeitsschritt anpassen, Erledigtes löschen.

## Wo wir stehen (29.12.2026)

Meilenstein 1 und 2 sind gebaut. Meilenstein 2 und die Nachträge liegen auf dem Zweig `claude/meilenstein-2`, noch nicht auf GitHub. Die automatischen Prüfungen sind auf dem PC des Nutzers bestanden, auch die echte App mit echtem TeX Live. Der Nutzer hat Meilenstein 2 ausprobiert und Nachträge gewünscht: schnelleres Kompilieren, Vorschau für Bilder und CSV, Pfade im Text, PDF herunterladen, Terminal ohne eigene Farben. Sie sind gebaut, aber von ihm noch nicht geprüft.

## Als Erstes

1. Mit dem Nutzer docs/TESTLISTE.md durchgehen und Fehler beheben. Besonders wichtig:
   - **Blockiger Hintergrund:** Hilft das neue Standard-Theme oder „Neutral“? Wenn nicht, die Grafikbeschleunigung von WebView2 als Ursache prüfen.
   - **Claude im schmalen Slot:** Bleibt es bei etwa 50, 65 und 80 Zeichen lesbar? Davon hängt das Claude-Panel in Meilenstein 5 ab. Ergebnis in ENTSCHEIDUNGEN.md eintragen.
2. Danach Meilenstein 3 (Historie) bauen. Der Plan ist besprochen:
   - Stände des ganzen Projekts als Kopie unter `%LOCALAPPDATA%`, unabhängig von Git. Unveränderte Dateien liegen nur einmal da.
   - Beim Öffnen und Schließen und beim Arbeiten alle 5 Minuten, nur bei Änderungen. Aufgehoben 48 Stunden, benannte Stände für immer.
   - Reiter „Historie“ mit Zeitleiste, Vergleich nebeneinander, Wiederherstellen für Datei oder Projekt. Vorher wird der jetzige Stand gesichert.
   - Danach Ersetzen im ganzen Projekt.
   - Vorschlag ohne Antwort des Nutzers: Hilfsdateien und Dateien über 50 MB auslassen und das anzeigen.

## Noch offen aus Meilenstein 2

- Ersetzen im ganzen Projekt. Bewusst erst nach der Historie, damit es sich rückgängig machen lässt.
- Links ins Internet im PDF sind nicht anklickbar.
- BibTeX verträgt bei `\include` keine Leerzeichen im Pfad. Texwell erklärt das nur.

## Gut zu wissen

- Der PC des Nutzers ist eingerichtet: Node und Rust über winget, Build Tools waren da. Neue Terminals finden beides erst nach einem Neustart von VS Code.
- Tempo beim Kompilieren messen: `dauer_mit_vielen_diagrammen` in `kompilieren/tests.rs`, nur mit einer Kopie.
- Vitest braucht den Laufwerksbuchstaben groß geschrieben (`S:\…`), sonst findet es seine Tests nicht.
- Die Rust-Tests kompilieren mit echtem TeX Live, wenn eines da ist. Einrichtung und Nachladen testet `einrichten_und_paket_nachladen`, Aufruf steht über dem Test. Nie auf das TeX Live des Nutzers richten, der Test verändert es.
- Zum Prüfen der echten App auf dem PC mit eigener Kennung bauen: `npm run tauri build -- --no-bundle --config '{"identifier":"de.texwell.probe"}'`. So bleiben die Einstellungen des Nutzers unberührt.
- Der Claude-Reiter ist noch ein Versuch. Er arbeitet mit echten Dateien und ohne Snapshots.
- Das Repository ist öffentlich: keine Zugangsdaten und keine privaten Texte einchecken.
