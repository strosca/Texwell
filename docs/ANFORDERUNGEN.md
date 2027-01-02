# Anforderungen

Ziel ist der Ablauf eines Online-LaTeX-Editors, aber lokal, schnell und mit eigenem Design: Ordner öffnen, Dateien, Code und PDF nebeneinander, Claude Code direkt in der App. Gedacht für Abschlussarbeiten, Paper und Uni-Abgaben mit Mathe.

## Feste Entscheidungen

| Bereich | Entscheidung |
|---|---|
| App-Rahmen | Tauri 2, Windows 10/11 |
| Oberfläche | React + TypeScript |
| Editor | CodeMirror 6 |
| PDF-Ansicht | PDF.js |
| LaTeX | schlankes TeX Live, von der App verwaltet |
| Fehlende Pakete | automatisch per texlive-pkgassist (tlmgr) |
| Kompilieren | latexmk mit pdfLaTeX, XeLaTeX, LuaLaTeX, BibTeX und Biber |
| Grammatik | LTeX+ (LanguageTool), nur lokal |
| Claude | Claude Code CLI mit Abo, keine API |

## Layout und Design

- Alles sind Reiter, die sich frei zusammenlegen, teilen (nebeneinander und untereinander) und in der Größe ändern lassen. Dateien, Gliederung und PDF sind immer da. Die Anordnung wird pro Projekt gemerkt.
- Nach dem Start erscheint die Startseite: links die zuletzt geöffneten Projekte, rechts Vorschau und Daten des gewählten, oben „Neues Projekt“, „Ordner öffnen“, „Importieren“ (ZIP, Word) und „Vorlagen“.
- Die Startseite ist nie leer: Das mitgelieferte Projekt „Erste Schritte“ ist eine kurze Anleitung zum Ausprobieren.
- Startanordnung: Dateien mit Gliederung, Editor, PDF.
- Oben eine schmale Leiste, sie ersetzt die Titelleiste von Windows: links das Projekt mit einem Zeichen, ob alles gespeichert ist, in der Mitte Kompilieren und Auto-Kompilieren, rechts Historie, Git, Claude und Einstellungen.
- Unten eine dünne Statusleiste: links Kompilierstand, Fehler und Standort im Dokument, daneben, ob die Datei formatiert ist (abschaltbar), rechts Cursor, Wörter, Hauptdatei. Links steht auch die Rechtschreibprüfung: drehender Kreis, solange sie rechnet, danach grüner Haken oder Zahl der Funde.
- Texwell startet maximiert. Über das Menü am Projektnamen öffnet sich ein weiteres Fenster, ein Projekt ist immer nur in einem davon offen.
- Strg und Plus oder Minus ändern die Größe der ganzen App in 5-%-Schritten.
- Das PDF lässt sich in ein eigenes Fenster lösen, etwa für einen zweiten Bildschirm, und wieder andocken. Lage und Größe bleiben pro Projekt gemerkt.
- Claude hat zuerst keinen eigenen Slot, lässt sich aber mit einem Knopf im Chat als Reiter andocken und wieder lösen. Der Knopf oben rechts blendet eine halbtransparente Eingabezeile über der App ein, die sich nach dem Absenden zum Chat aufklappt, so tief wie nötig. Breite und größte Tiefe lassen sich ziehen. Ein Klick daneben blendet aus, die Sitzung läuft weiter.
- Fehler als einklappbare Liste, nie als Popup. Hinweise verschieben nichts und verschwinden von selbst.
- Richtung „Inseln“, hell und dunkel, alles in einer Theme-Datei. Themes gelten für die ganze App bis auf das Logo, mit gleichem Kontrast. Die Akzentfarbe ist eigens wählbar. Name, Logo, Farben und Icons sind eigenständig, nichts von Overleaf übernehmen.

## Meilensteine

1. **Grundgerüst:** Fenster, Slots, Ordner öffnen, Dateibaum, Editor, Autosave
2. **Kompilieren:** TeX-Einrichtung, automatische Pakete, PDF, Fehlerliste, SyncTeX. Dazu Autovervollständigung und Suche im Projekt.
3. **Sicherheit:** Historie mit Vergleich und Wiederherstellen
4. **Sprache:** Rechtschreibung und Grammatik DE/EN
5. **Claude:** Snapshots, Diff, Zurücksetzen, Auswahl und Fehler an Claude (Chat und Terminal sind vorgezogen)
6. **Literatur und GitHub:** `\cite`-Suche, Git-Knöpfe (Zotero entfällt vorerst)
7. **Feinschliff:** ZIP-Import und -Export, Formatieren, Einstellungen, Installer (Vorlagen sind vorgezogen)

Fertig ist ein Meilenstein, wenn die App startet, die Tests laufen und der Nutzer die Testliste selbst geprüft hat.

## Funktionen in Version 1

**Workspace.** Ein Projekt ist ein normaler Ordner. Dateien anlegen, duplizieren, umbenennen, verschieben, in den Papierkorb löschen. Zuletzt geöffnete Projekte. ZIP-Import (Overleaf-Export) und ZIP-Export. Welche Ordner im Dateibaum offen sind, bleibt gemerkt, am Anfang sind alle zu. Hauptdatei automatisch erkennen, manuell änderbar. Änderungen von außen erkennen, bei Konflikten nachfragen.

**Editor.** Autosave nach einer einstellbaren Pause oder in festem Abstand, Strg+S speichert und kompiliert. Strg+Klick führt zu Dateien, eigenen Befehlen, Labels und Quellen. Die Gliederung zeigt die Nummern aus dem PDF, ein Klick springt im Text und im PDF. Linien zwischen Anfang und Ende, Klammern nach Tiefe gefärbt, Einklappen, alles ohne den Text zu ändern. Syntaxfarben, Vervollständigung für Befehle (auch eigene), Umgebungen, Dateinamen, `\ref` und `\cite`. Suchen und Ersetzen in Datei und Projekt, klickbare Gliederung über alle eingebundenen Dateien. Bilder, SVG, PDF und CSV als Vorschau. Dateipfade im Text sind farbig, zeigen eine Vorschau und öffnen die Datei. Bild per Drag & Drop oder Strg+V speichern und `figure` einfügen. Strg+Alt+F formatiert die Datei, ohne dass sich das PDF ändert. Umbrochene Argumente stehen untereinander.

**Kompilieren und PDF.** Auto-Kompilieren in Schreibpausen, nicht mitten in einer offenen Formel oder Klammer, pro Projekt abschaltbar. Strg+S kompiliert sofort, der Editor blockiert nie. Gezeichnete Diagramme und geladene Pakete werden wiederverwendet, solange sich nichts daran ändert. Einrücken zählt nicht als Änderung. Das fertige PDF lässt sich herunterladen. Über kleine Fehler geht LaTeX hinweg, das PDF ist trotzdem neu. Bei ernsten bleibt das letzte gute PDF sichtbar, Scrollposition und Zoom bleiben. Strg+Mausrad vergrößert dort, wo die Maus steht. Helle Seiten lassen sich dimmen. Weicht der Text vom PDF ab, steht unten „Noch nicht kompiliert“. SyncTeX in beide Richtungen. Fehler auf Deutsch mit Sprung genau zur Ursache, volles Log einsehbar. Pakete laden mit sichtbarem Fortschritt, ohne Internet kommt eine klare Meldung. Hilfsdateien in einem Unterordner. `shell-escape` ist aus und nur pro Projekt mit Warnung aktivierbar.

**Rechtschreibung und Grammatik (sehr wichtig).** Deutsch und Englisch, pro Projekt und per `babel`. Befehle, Mathe und Zitate sind keine Fehler. Was LTeX+ nicht kennt, prüft das Wörterbuch von Windows noch einmal, für Kommas und „das“ und „dass“ gibt es eigene Regeln. Unterstreichen, Vorschläge per Klick, Liste aller Funde, ein Wörterbuch für alle Projekte, einzelne Stellen ignorieren, Regeln abschaltbar, Stilregeln zuerst aus. Vollständig lokal.

**Historie.** Texwell legt nach jedem Arbeitsschritt einen Stand des Projekts an, unabhängig von Git und außerhalb des Projektordners. Die letzten 50 bleiben, benannte für immer. Zeitleiste mit Ästen wie bei GitHub, Vergleich, Wiederherstellen einzelner Dateien oder des Projekts. Wer zurückgeht und weiterarbeitet, beginnt einen neuen Ast, der verlassene bleibt.

**Literatur.** `\cite{` sucht in den `.bib`-Dateien des Projekts nach Autor, Titel und Jahr. Zotero nutzt der Nutzer nicht, es ist nicht angebunden.

**GitHub.** Status, Commit, Push, Pull per Knopf, Anmeldung über den Git Credential Manager, `.gitignore` für LaTeX. Das aktuelle PDF kommt mit in den Commit und lässt sich abwählen. Kein automatischer Push. Konflikte zeigen, nie ungefragt auflösen.

**Claude.** Ein Chat, hinter dem das unveränderte Claude Code läuft. Bilder, PDFs und Textdateien lassen sich einfügen, hineinziehen oder auswählen. Vor Änderungen zeigt Texwell den Vergleich und fragt. Claude sieht nie das Projekt, sondern eine Kopie unter `C:\ProgramData\Texwell\claude_workspace`, in der private Angaben durch Platzhalter ersetzt sind. Außerhalb davon ist alles gesperrt, auch andere Kopien, und es gibt keine Nachfrage dazu. Claude kann keine Programme starten. Den Befehl `\private{}` kennt jedes Projekt von selbst, im Editor steht ein Schloss davor. Privat ist, was mit `\private{}` markiert oder in der Durchsicht angehakt ist. Die Durchsicht kommt beim ersten Klick auf den Claude-Knopf und zeigt auch, welche Bilder und PDFs Claude sehen darf. Claudes Änderungen kommen mit den echten Angaben ins Projekt. Danach startet Claude mit dem Projekt im Hintergrund. Die Zustimmung lässt sich in den Einstellungen zurücknehmen, das löscht die Kopie. Anmeldung nur in Claude Code selbst. `ANTHROPIC_API_KEY` und `ANTHROPIC_AUTH_TOKEN` werden entfernt. Snapshot vor jeder Nachricht, danach Diff und Zurücksetzen, pro Datei oder für die ganze Antwort. Der Chat meldet den gesicherten Stand und zeigt, was vom Abo verbraucht ist. „Auswahl an Claude“ und „Fehler an Claude“ fügen nur ein, abgeschickt wird vom Nutzer. Ohne Claude Code funktioniert alles andere.

**Zeichnen.** SVG-Dateien und PDF-Seiten als Reiter bearbeiten: auswählen, verschieben, strecken, drehen, löschen, gruppieren, Füllung, Linie, Breite, gestrichelt, Deckkraft. Neue Rechtecke, Ellipsen, Linien, Pfeile, Linienzüge, Freihand und Text. Die Seite lässt sich an den Inhalt anpassen, das Ergebnis als PDF speichern. Erreichbar über die drei Punkte neben der Datei („Bearbeiten“). Gespeichert wird nur von Hand, bis dahin zeigt der Reiter einen Punkt.

**Zuschneiden.** PDF, PNG und JPEG auf einen Ausschnitt zuschneiden, bei PDFs auch Seiten weglassen. Speichern überschreibt die Datei, daneben gibt es „Als Kopie speichern“. SVG und PDF lassen sich als PDF oder SVG exportieren.

**Neue Projekte und Vorlagen.** Erst der Name, dann leeres Projekt, eigene Angaben (Ränder, Schrift, Größen, Überschriften, Kopf- und Fußzeile, Titelseite, Verzeichnisse, Literatur) oder eine der gespeicherten Vorlagen. Nichts davon ist Pflicht, Ausgefülltes wird umgesetzt. Eine Vorlage entsteht am besten aus einem Projekt: Texwell entfernt Text und Überschriften, übernimmt Aussehen, eigene Befehle und Deckblatt samt Bildern und ersetzt Name, Titel, Datum und Matrikelnummer durch Platzhalter. Uni und Betreuende bleiben. Welche Überschriften dabei sind, wählt der Nutzer, zuerst keine. Was er anklickt, ist in der Vorschau eingerahmt, jeder Schritt lässt sich zurücknehmen. Das Gerüst lässt sich durchsehen und mit Claude ändern. Vorlagen entstehen auch nach Angaben, von Hand oder mit Claude, oder aus einem Ordner oder einer ZIP-Datei ohne Änderung. Der jetzige Stand eines offenen Projekts lässt sich auch ganz als Vorlage speichern. Alles mit Vorschau als echtes PDF. Neue Projekte liegen in einem wählbaren Arbeitsordner.

**Word.** Eine Word-Datei (`.docx`) wird zu einem neuen LaTeX-Projekt mit Titel, Kapiteln, Bildern, Formeln, Tabellen, Fußnoten und Querverweisen. Die Word-Datei bleibt unverändert, nichts verlässt den PC. Was sich nicht übernehmen ließ, nennt Texwell danach.

**Nicht in Version 1:** visueller Editor für LaTeX, Beamer-Vorlagen, Echtzeit-Zusammenarbeit, Cloud-Sync, Mac/Linux, Plugins. Nicht ungefragt vorschlagen, aber auch nicht verbauen.

## Qualität

- Fenster nach höchstens 2 Sekunden bedienbar, Tippen ohne spürbare Verzögerung, auch bei 100 Seiten.
- Kein Datenverlust: atomar schreiben, nach einem Absturz den letzten Stand anbieten.
- Umlaute und Leerzeichen in Pfaden sowie OneDrive-Ordner funktionieren und werden getestet.
- Nach der Einrichtung läuft alles offline, außer Paket-Downloads, GitHub und Claude.
