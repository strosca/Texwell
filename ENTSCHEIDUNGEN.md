# Entscheidungen

Neueste zuerst. Jeder Eintrag: was und warum.

## Meilenstein 1 (28.12.2026)

- **Freie Anordnung mit Dockview** (MIT). Alle Bereiche und jede Datei sind Reiter, die sich zusammenlegen und in Slots teilen lassen. Wunsch des Nutzers, ersetzt die feste Aufteilung in vier Spalten. Werkzeug-Reiter lassen sich einklappen, aber nicht schließen, damit keiner verloren geht.
- **Design „Inseln“.** Vom Nutzer aus zwei Entwürfen gewählt.
- **Autosave nach einer Sekunde.** Lange genug, um nicht bei jedem Wort zu schreiben, kurz genug, dass kaum etwas verloren gehen kann. Beim Schließen des Fensters wird sofort gespeichert.
- **Entwürfe außerhalb des Projekts.** Kann Texwell nicht speichern (Konflikt, gesperrte Datei), liegt der Text unter `%LOCALAPPDATA%\de.texwell.app\entwuerfe` und wird beim nächsten Öffnen angeboten.
- **Nur UTF-8.** Andere Kodierungen öffnet Texwell nicht, statt Umlaute zu zerstören. Zeilenenden und BOM bleiben beim Speichern, wie sie waren.
- **LaTeX-Farben aus `@codemirror/legacy-modes`** (MIT). Das modernere `codemirror-lang-latex` steht unter AGPL.
- **Schriften Figtree und JetBrains Mono** (OFL) liegen der App bei, damit sie offline funktioniert.
- **Claude-Versuch im normalen Fenster** statt in einem eigenen Testprogramm. So lässt sich die Breite direkt an den Slots ausprobieren.

## Ergebnisse der Risikotests

Ausgeführt auf Windows-Rechnern von GitHub, Quelltext unter `versuche/`.

**TeX-Pakete und Pfade: bestanden.** Projekt in `Prüfung Öko\Kapitel ü …` mit pdfLaTeX, XeLaTeX, LuaLaTeX und Biber. Fehlende Pakete wurden nachgeladen, Hilfsdateien lagen im Unterordner, SyncTeX fand die Zeile. Für Meilenstein 2 heißt das:

- TeX Live ohne Dokumentation braucht rund 400 MB und war in gut einer Minute eingerichtet. Das hängt von der Leitung ab.
- Ablauf: `latexmk` direkt, bei fehlender Datei einmal texlive-pkgassist, danach wieder `latexmk`. Den Ausgabeordner bekommt pkgassist über `LATEXMKRCSYS`.
- pkgassist hat unter Windows keinen Starter `tlpa.cmd`. Aufruf über `texlua …\texlive-pkgassist.lua`.
- Zur Grundausstattung gehören `latexmk synctex cm-super biber xetex fontspec babel-german hyphen-german babel-english texlive-pkgassist`. Ohne `babel-german` meldet babel nur eine unbekannte Option, und pkgassist kann nicht helfen. Ohne `cm-super` entstehen unscharfe Bitmap-Schriften.
- Installationsort nie in einem Pfad mit Umlauten: sonst `C:\ProgramData\Texwell`.

**Grammatik bei 100 Seiten: bestanden.** 31.000 Wörter in fünf Kapiteln. Mathe, `\cite` und `\ref` lösten keine Fehlalarme aus, ein eingebauter Tippfehler wurde gefunden. Für Meilenstein 4 heißt das:

- Bereit nach 7 bis 14 s, erstes Kapitel 14 bis 18 s, weitere Kapitel rund 5 s, Änderungen 0,2 bis 0,3 s. Also im Hintergrund starten und nur offene Kapitel prüfen.
- Speicher rund 1,7 GB bei der Vorgabe von 2 GB. Die Obergrenze gehört gesenkt, dann neu messen.
- `JAVA_HOME` auf das mitgelieferte Java setzen. Sonst nimmt LTeX+ ein installiertes, womöglich zu altes Java und startet nicht.
- Download rund 300 MB, deshalb erst bei Bedarf laden statt im Installer.
- `babel` in `main.tex` gilt für LTeX+ nicht in Kapiteldateien. Texwell gibt die Sprache selbst mit.

**Claude im schmalen Panel: offen.** Braucht die Anmeldung des Nutzers, siehe docs/TESTLISTE.md.

## Aus der Machbarkeitsprüfung (28.12.2026)

- **Jahreswechsel bei TeX Live:** Sobald die nächste Ausgabe erscheint, auf das eingefrorene Archiv des installierten Jahres umstellen. Ein Wechsel ist eine Neuinstallation daneben und passiert nur auf Wunsch.
- **Claude im Vollbildmodus** (`CLAUDE_CODE_NO_FLICKER=1`) hält das Eingabefeld unten fest. `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` hilft gegen Textreste unter ConPTY. Ein Terminal braucht eine Festbreitenschrift, echte Sprechblasen gehen nicht.
- **Zotero:** Vorschlag Better BibTeX wegen fester Zitierschlüssel und Export. Endgültig vor Meilenstein 6 prüfen.
