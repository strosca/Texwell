# Hier geht es weiter

Übergabe an Claude Code in VS Code. Zuerst lesen, nach jedem Arbeitsschritt anpassen, Erledigtes löschen.

## Wo wir stehen (28.12.2026)

Meilenstein 1 ist gebaut und liegt auf `main`. Die automatischen Prüfungen der installierten App unter Windows sind bestanden. Der Nutzer hat die App noch **nicht** selbst ausprobiert.

## Als Erstes

1. Einrichtung prüfen: `npm install`, dann `npm run tauri dev`. Fehlt etwas, hilft README.md.
2. Mit dem Nutzer docs/TESTLISTE.md durchgehen und Fehler beheben. Zwei Punkte sind besonders wichtig:
   - **Claude im schmalen Slot:** Bleibt es bei etwa 50, 65 und 80 Zeichen lesbar? Davon hängt das Claude-Panel in Meilenstein 5 ab. Ergebnis in ENTSCHEIDUNGEN.md eintragen.
   - **Erster Start:** Dauerte auf den Testrechnern von GitHub 6 bis 33 s, der zweite rund 1 s. Ursache ungeklärt, vermutlich richtet WebView2 sein Profil ein. Auf dem PC des Nutzers messen, Ziel sind 2 s.
3. Danach Meilenstein 2 planen: höchstens 10 Zeilen und offene Fragen, dann auf das Okay warten.

## Vorschlag für Meilenstein 2 (noch nicht abgestimmt)

Die Ergebnisse der Risikotests in ENTSCHEIDUNGEN.md sind die Grundlage, `versuche/tex/pakete-und-pfade.ps1` ist ein funktionierendes Beispiel für den ganzen Ablauf.

1. TeX Live einrichten, mit sichtbarem Fortschritt und klarer Meldung ohne Internet.
2. Kompilieren in Rust als eigenes Modul: `latexmk` starten, alten Lauf abbrechen, fehlende Pakete nachladen.
3. PDF.js im vorhandenen Reiter „PDF“. Scrollposition und Zoom bleiben, bei Fehlern bleibt das letzte gute PDF.
4. Log auswerten: einklappbare Fehlerliste auf Deutsch mit Sprung zur Zeile.
5. SyncTeX in beide Richtungen, Hauptdatei erkennen, Auto-Kompilieren.
6. Vervollständigung und Suche im Projekt.

## Gut zu wissen

- In der App sind PDF-Reiter und Claude-Reiter noch Platzhalter und Versuch. Der Claude-Versuch arbeitet mit echten Dateien und ohne Snapshots.
- Das Repository ist öffentlich: keine Zugangsdaten und keine privaten Texte einchecken.
