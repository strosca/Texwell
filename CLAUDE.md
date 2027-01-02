# Texwell

Lokale Windows-App zum Schreiben von LaTeX. Ein einziger Nutzer, Windows 10/11.
Sprich Deutsch, kurz und ohne unnötigen Fachjargon. Auch Oberfläche, Bezeichner, Kommentare und Commits sind deutsch.

- Was die App können soll und die Meilensteine: @docs/ANFORDERUNGEN.md
- Was entschieden wurde und warum, dazu Ergebnisse der Risikotests: @ENTSCHEIDUNGEN.md
- Wie es weitergeht: @docs/WEITER.md
- Einrichtung auf dem PC: README.md

## Stand

**Zu Beginn jeder Sitzung docs/WEITER.md lesen.** Dort steht, was als Nächstes dran ist. Die Datei aktuell halten.

Meilenstein 1 (Grundgerüst), 2 (Kompilieren) samt Nachträgen, 3 (Historie), 4 (Sprache), 5 (Claude), 6 (Git, ohne Zotero) und 7 (Feinschliff) sind gebaut, dazu Startseite, Vorlagen, Claude als Chat, Zeichnen, Zuschneiden und Formatieren. Alles wartet auf die Prüfung durch den Nutzer (docs/TESTLISTE.md).
Version 0.7.0 ist noch nicht die endgültige: Der Nutzer bringt weitere Wünsche. Diesen Abschnitt danach anpassen.

## Befehle

| Zweck | Befehl |
|---|---|
| App mit Live-Neuladen starten | `npm run tauri dev` |
| Installationsdatei bauen | `npm run tauri build` |
| Typen prüfen und Oberfläche bauen | `npm run build` |
| Tests Oberfläche | `npm test` |
| Tests Rust | `cargo test --manifest-path src-tauri/Cargo.toml` (braucht vorher `npm run build`) |
| Bedienung im Browser prüfen, ohne Rust | `npm run build`, dann `node tests/fenster/oberflaeche.mjs [Bilderordner]`, ebenso `claude.mjs`, `zeichnen.mjs`, `historie.mjs`, `sprache.mjs`, `git.mjs`, `start.mjs`, `fenster.mjs` und `editor.mjs`, auch gleichzeitig, mit `BROWSER_PFAD` = Pfad zu Chrome oder Edge |

`tests/fenster/windows.mjs` prüft die installierte App. Er ersetzt die Einstellungen von Texwell und läuft deshalb nur auf GitHub.
Der Installer entsteht nur auf dem PC (`npm run tauri build`), GitHub baut keinen mehr. Die Tests auf GitHub sind ausgesetzt und starten nur von Hand, deshalb vor jedem Push alles lokal testen.

## Aufbau

```
src/                      Oberfläche (React, TypeScript)
  theme/theme.css         alle Farben, Abstände, Schriften, ein Block pro Theme
  theme/themen.ts         Liste der wählbaren Themes
  app/                    Fenster, Kopfleiste, Statusleiste, Startseite.tsx
    anordnung.ts          Reiter und Slots: öffnen, schließen, merken
    Slots.tsx             Dockview mit den Inhalten der Reiter
    speicherstand.ts      Zeichen neben dem Projektnamen: Ist alles gespeichert?
    Fensterleiste.tsx     Ersatz für die Titelleiste von Windows, Fläche zum Ziehen des Fensters
    zoom.ts               Größe der ganzen Oberfläche (Strg und Plus oder Minus)
  gemeinsam/rust.ts       einzige Verbindung zum Rust-Teil
  gemeinsam/Teiler.tsx    ziehbare Trennwand zwischen zwei Bereichen
  module/dateien/         Dateibaum
  module/editor/          CodeMirror, struktur.ts und uebersicht.ts (Linien, Klammerfarben, Einklappen), suchfeld.ts (Strg+F), gliederung.ts (Überschriften mit Nummern wie im PDF), dokumente.ts (Autosave, Konflikte),
                          pfade.ts (Dateipfade im Text: Farbe, Vorschau, Strg+Klick),
                          verweise.ts (eigene Befehle, wohin Strg+Klick führt),
                          privatzeichen.ts (Schloss und Farbe für \private),
                          vorschlaege.ts (eigene Befehle, \ref, Dateien, \cite nach Autor, Titel und Jahr)
  module/formatieren/     Strg+Alt+F: ordnen.ts (Einzüge, Umbrüche, bündige Tabellen), formatieren.ts, Formatierstand.tsx (in der Statusleiste)
  module/git/             git.ts (Commit, Push, Pull), GitReiter, Commits.tsx (Graph), Konflikt, stellen.ts (Konfliktzeichen zerlegen)
  module/projekt/         Projekt öffnen, index.ts (Hauptdatei, Labels, Quellen), texte.ts
  module/kompilieren/     wann kompiliert wird, pausen.ts (Schreibpause, Halbfertiges), log.ts (Fehler auf Deutsch), ursache.ts (wo es wirklich hakt), Fehlerliste
  module/pdf/             PDF.js, ansicht.ts tauscht das PDF ohne Flackern, Blaetter.tsx für Vorschauen; fenster.ts und PdfFenster.tsx (eigenes Fenster),
                          helligkeit.tsx (Blatt dimmen), fundstelle.ts (Text im PDF finden, für den Rahmen in der Vorschau)
  module/suche/           Suche im Projekt, Feld über dem Dateibaum; ersetzen.ts (im ganzen Projekt)
  module/historie/        historie.ts (wann ein Stand entsteht, Zurückgehen), graph.ts und Aeste.tsx (Äste, auch für Git), Vergleich
  module/sprache/         Rechtschreibung und Grammatik: sprache.ts (wann geprüft wird, lebt außerhalb von React),
                          ltex.ts (Gespräch mit LTeX+), text.ts (Sprache erkennen, falsche Funde verwerfen),
                          regeln.ts (eigene Regeln für Kommas, das/dass, Einzahl und Mehrzahl), zweitmeinung.ts (Wörterbuch von Windows),
                          fachwoerter.ts (Namen und Fachwörter, die LTeX+ nicht kennt),
                          unterstreichen.ts, karte.ts (Vorschläge per Klick), Funde.tsx (Liste, Statusleiste)
  module/zeichnen/        Vektorgrafiken: flaeche.ts (Maus, Auswahl, Formen), geometrie.ts,
                          svg.ts (einlesen, säubern, Seitengröße), zeichnen.ts (Bearbeiten, PDF hin und zurück)
  module/vorschau/        Inhalt eines Datei-Reiters: Editor, Bild, PDF oder Tabelle; ansichten.ts (Ansicht und
                          Seite je Datei), Speichern.tsx (Speichern, Kopie), export.ts (als PDF oder SVG)
  module/zuschneiden/     Bilder und PDF-Seiten zuschneiden, Seiten weglassen; schnitt.ts, bild.ts (PNG, JPEG)
  module/einstellungen/   Reiter mit Projekteinstellungen, Allgemein.tsx (auch auf der Startseite)
  module/uebersicht/      Vorschau und Daten eines Projekts auf der Startseite
  module/layout/          neue Projekte und Layouts: angaben.ts (alle Felder), erzeugen.ts (LaTeX daraus), probe.ts (Beispieltext),
                          vorschau.ts, claude.ts (Claude füllt die Felder aus), Formular, Layouts, NeuesProjekt, Werkstatt (Maske für Vorlagen),
                          ableiten.ts (Gerüst aus einem Projekt), persoenlich.ts (Platzhalter), latex.ts, geruest.ts (Gespräch mit Claude darüber)
  module/vorlagen/        Layouts aus fertigen Dateien, Projekte als ZIP öffnen und exportieren
  module/word/            Word-Datei als Projekt öffnen, bericht.ts (Hinweise danach)
  module/claude/          Ebene über der App: chat.ts (Sitzung, lebt außerhalb von React),
                          verlauf.ts (JSON-Zeilen verstehen), sicherung.ts (Stand vor und nach jeder Antwort,
                          Zurücksetzen), groesse.ts (Tiefe nach Inhalt, Ränder zum Ziehen), ClaudeSlot.tsx (Claude als Reiter), einfuegen.ts (Auswahl und Fehler an Claude), anhang.ts, Markdown
  module/privat/          was Claude nicht sieht: finden.ts (Vorschläge), Durchsicht.tsx, privat.ts (wann die Kopie entsteht und Änderungen
                          zurückkommen), verschmelzen.ts (beide haben dieselbe Datei geändert),
                          marken.ts (Platzhalter und echte Angabe in Claudes Antworten)
src-tauri/src/            Windows-Teil (Rust)
  dateien/                lesen, atomar schreiben, Papierkorb, beobachten, Entwürfe
  anleitung/              das Projekt „Erste Schritte“, damit die Startseite nie leer ist (Quellen in vorlagen/anleitung)
  einstellungen/          zuletzt geöffnet, Anordnung pro Projekt, Hell/Dunkel
  historie/               Stände des Projekts: sichern, ausdünnen, wiederherstellen
  instanz/                mehrere Fenster von Texwell: Sperren, damit ein Projekt nur einmal offen ist
  kompilieren/            latexmk, TeX Live finden und einrichten, Pakete, SyncTeX,
                          fortschritt.rs (Balken aus den Seitenzahlen von TeX),
                          diagramme.rs und .tex (gezeichnete TikZ-Diagramme wiederverwenden),
                          vorspann.rs und .tex (geladene Pakete als TeX-Format wiederverwenden),
                          abgeschottet.rs (PDF für Claude, prüft jede gelesene Datei)
  git/                    ruft das installierte git.exe auf, Fehler auf Deutsch
  sprache/                LTeX+ laden, starten, Nachrichten durchreichen; windows_buch.rs (Wörterbuch von Windows)
  pdf/                    eigenes Fenster für das PDF: öffnen, Lage merken, passenden Bildschirm finden
  zeichnen/               PDF-Seite zu SVG (pdftocairo), SVG zu PDF (unsichtbares WebView2-Fenster)
  zuschneiden/            Seiten eines PDFs weglassen, zuschneiden, ersetzen (lopdf)
  layout/                 Vorschau setzen, Layouts speichern, entwurf.rs (Claude ohne Werkzeuge und ohne Projekt)
  uebersicht/             Daten und PDF eines Projekts lesen, ohne es zu öffnen
  vorlagen/               gespeicherte Layouts und Vorlagen, neue Projekte, ZIP lesen und schreiben
  word/                   Word zu LaTeX: mod.rs (Pandoc laden und aufrufen), latex.rs (schreibt das LaTeX),
                          zeichen.rs (Sonderzeichen, Formeln), bilder.rs (EMF und WMF zu PNG), probe/ (Word-Datei für die Tests)
  herunterladen.rs        Programme laden und Prüfsumme vergleichen (LTeX+, Pandoc)
  claude/                 chat.rs (Claude Code mit JSON-Zeilen), mod.rs (Programm finden, Anmeldung)
  privat/                 zensor.rs (Platzhalter), kopie.rs (zensierte Kopie, Änderungen zurück), leitung.rs (prüft jede Zeile
                          von und zu Claude), ersatz.rs (leere Bilder), mod.rs (Merkzettel, Ordner, Rechte)
src-tauri/vorlagen/       das leere Projekt und die Anleitung
tests/fenster/            Bedientests, attrappe.js ersetzt Rust und Claude im Browser
versuche/                 Risikotests für TeX Live und LTeX+
```

## Regeln

- Immer nur ein Meilenstein. Davor ein Plan mit höchstens 10 Zeilen und offenen Fragen, dann auf das Okay warten. Danach: was geht, was fehlt, wie testen.
- Nichts als getestet ausgeben, was nicht ausgeführt wurde. Was sich nicht prüfen lässt, kommt in docs/TESTLISTE.md.
- Die festen Entscheidungen in docs/ANFORDERUNGEN.md nur ändern, wenn etwas technisch nicht geht. Dann erklären und eine Alternative vorschlagen.
- Vor jeder neuen Abhängigkeit aktuelle Version, Lizenz und Windows-Tauglichkeit nachsehen. Kein AGPL, deshalb nicht `codemirror-lang-latex`.
- Designwünsche zuerst in `theme/theme.css` umsetzen. In Komponenten stehen keine festen Farben.
- Entscheidungen mit Begründung in ENTSCHEIDUNGEN.md eintragen.
- Eine neue Funktion ist ein eigenes Modul, mit gleichem Namen in `src/module/` und `src-tauri/src/`.

## Fallen

- **Nie still überschreiben.** Projektdateien schreiben nur `dateien::speichern` und `bytes_speichern`. Sie vergleichen vorher den Stand auf der Platte. `erwartet: null` nur, wenn der Nutzer zugestimmt hat.
- Rust-Befehle bekommen das Projekt immer mit. So landet ein verspätetes Speichern nie im falschen Ordner. Pfade in der Oberfläche sind relativ zum Projekt, mit `/`.
- Ein `Dokument` lebt außerhalb von React, damit beim Verschieben von Reitern weder Text noch Undo verloren gehen.
- Windows unterscheidet keine Groß- und Kleinschreibung: nie zwei Dateien wie `anordnung.ts` und `Anordnung.tsx`.
- Was `Slots.tsx` an Dockview gibt, muss außerhalb der Komponente stehen. Ein neues Objekt bei jedem Zeichnen setzt die Slot-Breiten zurück.
- `dragDropEnabled: false` in tauri.conf.json muss bleiben, sonst lassen sich unter Windows keine Reiter ziehen.
- Ein neuer Rust-Befehl braucht drei Stellen: `main.rs`, `gemeinsam/rust.ts` und `tests/fenster/attrappe.js`.
- Die Zeichenfläche ändert nur über `Dokument.ersetzen`. In die Datei kommt das erst mit `speichern()` durch den Nutzer. Alles Automatische ruft `sichern()` auf, das legt dann nur einen Entwurf an.
- Zu einer Datei gehört immer nur ein `Dokument`. Was es enthält, sagt `Ablage.kennung`: der Text, eine PDF-Seite als SVG oder ein Zuschnitt. Ansicht und Seite wechselt nur `wechseln()`, das fragt vorher nach Ungespeichertem.
- Die Historie löscht Inhalte erst, wenn die neue Liste geschrieben ist, und fasst nichts an, was sie nicht sichern konnte. Vor jedem Wiederherstellen entsteht ein Stand mit `zwang`.
- LTeX+ bekommt den Text aus `vorbereiten`. Dabei darf sich keine Stelle verschieben, also nur gleich lang ersetzen.
- Falsche Funde gehören in `stimmt` (`text.ts`), mit Test. Wörterbuch und abgeschaltete Regeln filtert Texwell selbst, LTeX+ weiß davon nichts.
- `regeln.ts` meldet nur Eindeutiges. Jede neue Regel braucht Sätze, bei denen sie still bleibt, und eine Messung an echten Texten.
- Ein Theme nennt nur Fläche, Schrift, Akzent und Codefarben. Abstufungen stehen einmal für alle in `theme.css`. Ob es hell oder dunkel ist, steht in `data-art`. Das Logo hat feste Farben.
- LTeX+ bekommt den Text jedes Mal neu geöffnet, nie als Änderung (`didChange`). Sonst verschweigt es Fehler am zuletzt getippten Wort.
- Der Formatierer ändert nur Leerraum, der im PDF nichts ausmacht. `leerraumAenderungen` prüft das und bricht sonst ab. Im Zweifel eine Stelle in Ruhe lassen. Zweimal formatieren muss dasselbe ergeben wie einmal.
- Git läuft ohne Job-Objekt, weil die Anmeldung einen Browser öffnen kann. Pfade gehen über die Standardeingabe, nie in die Befehlszeile.
- Texwell macht nie von selbst einen Commit oder Push und löst keinen Konflikt ungefragt.
- An LTeX+ geht immer nur eine Prüfung zugleich, und die Ausgabe `stderr` wird verworfen: Darin stehen Teile des Textes.
- Lesehilfen im Editor nur malen (`uebersicht.ts`), nie Zeichen einfügen. So bleiben Datei und Kopiertes reiner LaTeX-Text.
- Klassennamen in `app.css` gelten überall. Vor einem neuen Namen nachsehen, ob es ihn schon gibt.
- Windows zeichnet keine Titelleiste (`decorations: false`). Jede Ansicht, die das ganze Fenster füllt, braucht die Knöpfe und `ziehbar` aus `Fensterleiste.tsx`.
- Hinweise nur über `melden()`. Nichts einblenden, was die Oberfläche verschiebt.
- Menüs und Ähnliches mit `position: fixed` gehören per `createPortal` in `document.body`. In einem Reiter werden sie versetzt und abgeschnitten.
- Fremdes SVG kommt nur durch `einlesen` in die Oberfläche und nur in den Schattenbaum.
- `pdftocairo` immer mit `-noshrink -nocenter` aufrufen, auch zum Nachmessen. Sonst verkleinert es den Inhalt unbemerkt.
- `public/druck.html` darf kein `<style>` enthalten. Tauri sperrt sonst die Stil-Attribute der Zeichnung.
- Welche Fehler klein sind, entscheidet nur `kleine_fehler` in `kompilieren/mod.rs`. Die Oberfläche richtet sich nach `art: 'gut'`.
- Was TeX im Projekt findet, sagt nur `Orte::auffindbar`: Pfade zählen ab der Hauptdatei und ab dem Projektordner. Eine eigene Suche übersieht Dateien.
- Automatische Läufe speichern nicht selbst. Sonst löst jedes Tippen über den Fingerabdruck den nächsten Lauf aus.
- Einzelne neue Diagramme nimmt `nebenher` in `.texwell/gemerkt/bau` auf. Es darf die Hilfsdateien des sichtbaren Laufs nicht anfassen.
- Gemerkte Diagramme dürfen nie falsch sein. Im Zweifel in `diagramme.rs` als unsicher einstufen, dann wird jedes Mal gezeichnet. `diagramme.tex` muss mit pdfLaTeX, XeLaTeX und LuaLaTeX laufen.
- Welche Dateien ein Diagramm benutzt, bestimmt `gemeint`: Im Zweifel zählen alle dieser Art. `schlicht` darf nur gleichsetzen, was TeX gleich liest.
- Dasselbe gilt für den gespeicherten Vorspann. Ein Format vergisst PDF-Objekte und alles, was schon auf der Seite steht, ohne Fehlermeldung. `vorspann.tex` erkennt das und lehnt ab. Wer dort etwas ändert, vergleicht die Seiten als Bild.
- Der Durchgang ohne latexmk zählt nur, wenn danach alle Hilfsdateien gleich sind und sich außer `.tex` nichts geändert hat (`rund`, `notizen`).
- Aus Word nie Pandocs eigenes LaTeX übernehmen. `latex.rs` läuft zweimal: erst Ziele und Verweise sammeln, dann schreiben. Beide Durchgänge müssen dieselben Labels vergeben.
- Eine Paketinstallation nie abbrechen, sonst ist TeX Live beschädigt.
- Die Sitzung mit Claude gehört in `chat.ts`, nie in eine Komponente. Sonst beendet sie jeder Umbau der Oberfläche.
- Vor jeder Nachricht sichert `vorherSichern` das Projekt, erst danach geht sie hinaus. Nicht erst beim ersten Werkzeug: Ohne Rückfrage ändert Claude sofort.
- Das PDF-Fenster ist eine eigene Oberfläche mit eigenem Speicher (`imFenster`). Es bekommt seinen Stand nur über `pdf-spiegel` und bittet mit `wuenschen`. Dort nie Dokumente öffnen, speichern oder kompilieren. Neue Rechte dafür gehören in `capabilities/pdf.json`.
- Der Slot des PDFs ist währenddessen nur versteckt. Er darf nicht entfernt werden, sonst findet das PDF seinen Platz nicht wieder.
- Verlauf und Eingabe stecken immer in `huelle` (`ClaudeSlot.tsx`). Beim An- und Abdocken zieht sie im Ganzen um, nie neu zeichnen.
- Was „an Claude“ geht, landet nur im Eingabefeld. Abschicken muss immer der Nutzer.
- Ein neues Feld für Layouts steht nur in `angaben.ts` und `erzeugen.ts`. Formular, Prüfung und Anleitung für Claude richten sich danach. Danach mit echtem LaTeX prüfen.
- Ändert sich die Bedienung, `vorlagen/anleitung` mit anpassen und das PDF in `src/anleitung/` neu setzen. Dort nur nennen, was es wirklich gibt.
- Keine Auslassungspunkte am Ende von Knöpfen, Menüs und Meldungen.
- „Layout“ im Code heißt in der Oberfläche „Vorlage“.
- `ableiten.ts` nimmt nur auf, was es kennt: Im Zweifel fällt Text weg. Das Original wird nur gelesen. Claude bekommt nur das Gerüst und erst nach der Rückfrage. Nach Änderungen an echten Projekten setzen und das Deckblatt vergleichen.
- `PERSOENLICH` in `layout/claude.ts` geht nie an Claude. Ein neues Feld für Namen oder Nummern gehört dort hinein.
- Ohne Zustimmung zum Projekt läuft kein Claude. Jeder neue Weg zu Claude geht durch `erlaubt` in `chat.ts`, jeder Startbefehl in Rust prüft `claude_erlaubt`. Verspricht die Meldung etwas anderes als bisher, ein neues Feld nehmen, damit neu gefragt wird.
- Claude läuft nur im Ordner der Kopie. Ihm nie den Pfad des Projekts geben, auch nicht in Meldungen. Zensiert wird nur in Rust, und alles geht durch `Leitung`, hinaus und herein.
- Claude bekommt nie ein Werkzeug, das Programme startet oder ins Netz geht. Für sie gilt die Sperre von Claude Code unter Windows nicht. Ein neues Werkzeug braucht in `leitung.rs` eine Prüfung seiner Pfade.
- In die Kopie schreibt nur `kopie.rs`. Was sich nicht als Text lesen lässt, kommt nur nach Freigabe hinein, sonst als leerer Ersatz. Im Zweifel bleibt eine Datei draußen.
- Ein Platzhalter wird nie neu vergeben. Sonst setzt Texwell später den falschen Namen ein.
- `privatHolen` vor `privatStellen`, sonst sind Claudes Änderungen verloren. Mitten in einer Antwort die Kopie nicht verändern.
- Das PDF für Claude nur mit `abgeschottet.rs` setzen, nie mit `uebersetzen`. TeX Live 2026 liest sonst über `\input` jede Datei des PCs.
- Jedes Fenster ist ein eigenes Programm. Was alle teilen (Einstellungen, Paketinstallation), nur unter der Sperre ändern und vorher neu lesen. Ordner für Zwischenergebnisse brauchen `instanz::nummer`.
- Speichert Texwell erst nach einer Weile, liegt der Text bis dahin als Entwurf bereit. Diese eine Sekunde nicht an die Einstellung hängen.
- Auf den Seiten des PDFs gehört `::after` PDF.js, es blendet das Element aus.
- Bedientests merken nicht, ob etwas abgeschnitten oder verdeckt ist. Neue Oberfläche immer als Bild ansehen.
- Keine echten Namen in Tests, das Repository ist öffentlich.
- Antworten von Claude nie als HTML einsetzen.
- Claude läuft nur über das unveränderte Claude Code mit dem Abo des Nutzers. Keine API, kein Agent SDK, keine Zugangsdaten lesen.
