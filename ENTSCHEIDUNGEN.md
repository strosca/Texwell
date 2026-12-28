# Entscheidungen

Neueste zuerst. Jeder Eintrag: was und warum.

## Nachträge zu Meilenstein 2 (29.12.2026)

- **Texwell merkt sich gezeichnete Diagramme.** Gemessen an einem Projekt des Nutzers mit 69 Seiten und 45 Diagrammen: Ein Durchgang dauerte 51 s, davon 46 s für TikZ und pgfplots. Jetzt dauert ein geändertes Wort 8 s, der allererste Lauf 90 s. Die Seiten sehen gleich aus, nur Schraffuren können minimal versetzt sein. Das PDF wurde in diesem Projekt größer (7,2 statt 5,2 MB).
- **Eigene Lösung statt `memoize` oder `external`.** `memoize` merkt sich auch Teile von `tcolorbox` und meldete im Projekt des Nutzers Fehler. `external` übersetzt für jedes Diagramm das ganze Dokument und braucht `shell-escape`. Texwell nimmt alle neuen Diagramme in einem Lauf auf.
- **Im Zweifel wird gezeichnet.** Diagramme mit Verweisen, Nummern, `remember picture`, in Schleifen oder Argumenten merkt sich Texwell nicht. Änderungen an Vorspann, Definitionen oder Datendateien zeichnen alles neu. Mit `shell-escape` und in Beamer ist es aus, pro Projekt lässt es sich abschalten.
- **Das PDF erscheint nach dem ersten Durchgang**, Verweise zieht LaTeX danach nach. Bei XeLaTeX geht das nicht, dort entsteht das PDF erst am Ende.
- **Das erste Zeichnen läuft zu Ende**, auch wenn ein neuer Lauf wartet. Sonst käme es beim Tippen nie zum Schluss. „Abbrechen“ beendet es trotzdem.
- **Das Terminal hat feste Farben**, die des Windows-Terminals, in jedem Theme. Wunsch des Nutzers, ersetzt den „Chat-Look“.
- **SVG wird als Bild eingebunden**, nicht als Teil der Oberfläche. So laufen darin keine Skripte.

## Meilenstein 2 (28.12.2026)

- **Vorhandenes TeX Live wird mitbenutzt**, vom Nutzer so gewählt. Texwell richtet nur dann ein eigenes unter `C:\ProgramData\Texwell\texlive` ein, wenn keines da ist. Weicht von „von der App verwaltet“ ab, spart 400 MB. Fehlende Pakete, das Hilfspaket `texlive-pkgassist` und eine nötige Erneuerung von `tlmgr` kommen dann in das TeX Live des Nutzers.
- **Automatisch kompiliert wird, wenn sich ein Fingerabdruck aller Projektdateien ändert.** So lösen auch Änderungen durch Claude oder Zotero einen Lauf aus, eigenes Speichern aber nur einen.
- **Die Ansicht zeigt eine Kopie** in `.texwell/anzeige`. TeX überschreibt sein PDF auch bei Fehlern, die Kopie bleibt das letzte gute.
- **Eine `latexmkrc` wird ignoriert** (`-norc`), außer das Projekt darf Programme starten. Sie ist ein Perl-Programm und würde die Sperre für `shell-escape` umgehen. Die Erlaubnis liegt in den Einstellungen der App, nicht im Projekt.
- **pkgassist bekommt eine Probedatei** statt des Projekts. Sonst müsste es den Ausgabeordner kennen und würde die `latexmkrc` ausführen.
- **Fester Paketserver** im eigenen TeX Live. `mirror.ctan.org` leitet jede Anfrage auf einen anderen Server, manche sind veraltet, dann gilt ein vorhandenes Paket als unbekannt. Erst wenn der Server versagt, wählt Texwell einen neuen.
- **Dem Erfolgscode von `tlmgr.bat` ist nicht zu trauen**, er ist auch nach einem Abbruch 0. Texwell liest die Ausgabe.
- **Kindprozesse laufen in einem Job-Objekt von Windows** (`windows-sys`, MIT/Apache). Nur so enden Perl, TeX und Biber beim Abbrechen mit. Paketinstallationen sind ausgenommen, eine halbe würde TeX Live beschädigen.
- **PDF.js 6.5** (Apache-2.0) mit eigenem Betrachter, **@codemirror/autocomplete** (MIT). Links ins Internet sind im PDF aus, sie würden Texwell selbst wegnavigieren.
- **Zwölf Themes in einem Einstellungsreiter**, Wunsch des Nutzers und deshalb vorgezogen. Das Standard-Theme ist fast grau statt grünlich: Der Nutzer sah auf seinem Bildschirm (Samsung C24F390) im Hintergrund ein blockiges Muster, das auf Screenshots fehlt. Es entsteht also erst bei der Anzeige. Ob das hilft, ist offen.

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

**Startzeit auf dem PC des Nutzers: bestanden.** Startseite ohne Projekt, fertig gebaute App: erster Start 1,2 s, danach 0,5 bis 0,8 s. Ziel sind 2 s. Die 6 bis 33 s auf den Rechnern von GitHub traten hier nicht auf.

**Claude im schmalen Panel: offen.** Braucht die Anmeldung des Nutzers, siehe docs/TESTLISTE.md.

## Aus der Machbarkeitsprüfung (28.12.2026)

- **Jahreswechsel bei TeX Live:** Sobald die nächste Ausgabe erscheint, auf das eingefrorene Archiv des installierten Jahres umstellen. Ein Wechsel ist eine Neuinstallation daneben und passiert nur auf Wunsch.
- **Claude im Vollbildmodus** (`CLAUDE_CODE_NO_FLICKER=1`) hält das Eingabefeld unten fest. `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` hilft gegen Textreste unter ConPTY. Ein Terminal braucht eine Festbreitenschrift, echte Sprechblasen gehen nicht.
- **Zotero:** Vorschlag Better BibTeX wegen fester Zitierschlüssel und Export. Endgültig vor Meilenstein 6 prüfen.
