# Entscheidungen

Neueste zuerst. Jeder Eintrag: was und warum.

## Sprachprüfung, Akzentfarbe, Historie und Git (02.01.2027)

Wünsche des Nutzers.

- **Was LTeX+ nicht kennt, prüft das Wörterbuch von Windows noch einmal.** Gemeldet wird nur, was beide ablehnen. Es ist auf jedem Windows mit dieser Sprache da, läuft auf dem PC und braucht keinen Download. Fehlt die Sprache, zählt nur LTeX+. Aufgerufen wird es über `windows` 0.62 (MIT/Apache), das ohnehin in Tauri steckt.
- **Dazu gelten** lange Wörter, deren zwei Teile Windows kennt („Ruhephasen“), Namen aus den `.bib`-Dateien und englische Wörter in Hervorhebungen und mit Bindestrich. Die prüft LTeX+ noch einmal auf Englisch, das kostet beim ersten Mal einige Sekunden.
- **Eigene Regeln für Kommas, „das“ und „dass“, Einzahl und Mehrzahl** (`regeln.ts`). Von 60 Fehlersätzen fand LTeX+ 35, auch mit seinen strengsten Einstellungen. Zusammen sind es 53. Dazu kommen Kleinschreibung nach Überschriften und Verbformen als Nomen („Heiz-Regle“), die jedes Wörterbuch durchlässt. In den 30 LaTeX-Dateien des Nutzers meldeten die eigenen Regeln 4 Stellen, alle zu Recht. Lieber übersehen sie etwas, als Falsches zu melden.
- **Gemessen an einem Bericht des Nutzers:** vorher rund 30 Meldungen, fast alle falsch, darunter Dateinamen in eigenen Befehlen. Jetzt 2, beide echte Kommafehler.
- **Ein Theme gilt für die ganze App, das Logo bleibt.** Es nennt nur Fläche, Schrift, Akzent und Codefarben. Die Abstufungen zwischen den Flächen berechnet Texwell für alle gleich, damit der Kontrast nicht vom Theme abhängt.
- **Akzentfarbe der App in acht Pastelltönen**, sonst gilt die Farbe des Themes. Flächen sind pastellfarben mit dunkler Schrift, Linien und Schrift auf hellem Grund eine dunklere Stufe davon, sonst wären sie nicht zu lesen.
- **Statusleiste ohne Bläschen**, ein Strich am Ende jedes Eintrags. Ersetzt die festen Breiten.
- **Trennwände in Git und Historie lassen sich ziehen**, Doppelklick stellt zurück. Gemerkt wird das für alle Projekte.
- **Git: „Commits“ und die offene Datei sind zwei Reiter** statt eines Knopfs zum Zurückgehen.
- **Historie: „Änderung“ und „Vergleich mit jetzt“ sind Reiter** mit einer Linie unter dem gewählten und einem Satz dazu. Der Schleifenpfeil in der Zeile holt nur diese Datei zurück.
- **Der Dimmer liegt über der ganzen PDF-Ansicht** statt auf jeder Seite. Vorher blitzte beim schnellen Scrollen das helle Blatt durch.

## \private ohne Einrichten, Gliederung springt im PDF (02.01.2027)

Wünsche des Nutzers.

- **Texwell trägt die Zeile für `\private` beim Öffnen selbst in die Hauptdatei ein**, wenn sie im Projekt fehlt. Neue Projekte haben sie schon. Sie steht in der Datei und wird nicht nur beim Kompilieren ergänzt, damit das Dokument auch ohne Texwell funktioniert. Wer sie löscht, bekommt sie beim nächsten Öffnen wieder.
- **Der Preis:** Ändert sich der Vorspann, zeichnet Texwell gemerkte Diagramme einmal neu.
- **`\private{…}` ist im Editor farbig und hat ein Schloss davor**, in derselben Farbe wie die echten Angaben im Chat.
- **Ein Klick in der Gliederung zeigt die Stelle auch im PDF.** Beginnt die Überschrift eine neue Seite, zählt die letzte Seite, die zu dieser Zeile gehört. Sonst landete man in der Fußzeile davor.

## Speichern, Fenster, Vorschläge und Vorlagen (02.01.2027)

Wünsche des Nutzers.

- **Von selbst gespeichert wird 5 s nach der letzten Eingabe**, einstellbar auch in festem Abstand, von 1 s bis 5 min. Ersetzt die eine Sekunde aus Meilenstein 1. Der Text liegt trotzdem nach 1 s als Entwurf bereit, ein Absturz kostet also nichts.
- **Strg+S speichert und kompiliert immer**, egal wo der Cursor steht. Weicht der Text vom PDF ab, steht unten „Noch nicht kompiliert“.
- **„Neues Fenster“ startet Texwell ein zweites Mal.** Ein Projekt ist nur in einem Fenster offen, sonst überschrieben sich beide. Pakete installiert immer nur eines.
- **Texwell startet maximiert**, nicht im echten Vollbild: Dort fehlten Taskleiste und Uhr.
- **Gelöschte Projekte verschwinden von der Startseite**, bleiben aber gemerkt. So sind sie wieder da, wenn nur ein Laufwerk fehlte.
- **Die Gliederung zählt selbst wie LaTeX**, auch bei eigenen Überschriftenbefehlen. Die Nummern stehen so schon vor dem Kompilieren da. Verglichen mit dem Inhaltsverzeichnis eines echten Projekts.
- **Das PDF lässt sich dimmen**, mit einem Schleier statt vertauschten Farben, damit Bilder richtig aussehen. Fadenkreuz und die Knöpfe zum Vergrößern sind weg, es bleiben Strg+Mausrad und Alt+Eingabe.
- **Beim Ableiten ist kein Kapitel gewählt**, dann stehen dort „Kapitel“ und „Abschnitt“. Gewählte kommen mit ihrem echten Titel, immer ohne Text. Ersetzt die Vorgabe vom 01.01.
- **Ein Datum wird immer zu `TT.MM.JJJJ`**, auch `\today`. Ein Semester bleibt stehen.
- **Den Installer baut nur noch der PC.** Was unter Releases liegt, bleibt alt, bis jemand es ersetzt.

## Privatmodus für Claude (02.01.2027)

Wunsch des Nutzers: Claude soll Namen und Nummern nie sehen und aus dem Projekt nicht herauskommen.

- **Claude arbeitet immer in einer Kopie**, auch wenn nichts zu ersetzen ist. Sie liegt unter `C:\ProgramData\Texwell\claude_workspace` in einem Ordner mit zufälligem Namen, weil dort kein Benutzername im Pfad steht. Nur das eigene Windows-Konto darf hinein.
- **Ersetzt wird durch Platzhalter wie `PrivatAA`**, in Text, Dateinamen, Chat und Textanhängen. Jede Schreibweise hat einen eigenen, damit beim Zurücksetzen genau das Alte herauskommt. Die Liste liegt in den Daten der App.
- **Im Chat steht Claudes Platzhalter und dahinter farbig die echte Angabe.** Wunsch des Nutzers: Vorher las es sich, als wüsste Claude die Namen.
- **`\private{…}` ist der sichere Weg, Texwells Vorschläge sind die Hilfe.** Was das Programm findet, ist vorausgewählt. Kommt später ein Name dazu, hält Texwell die nächste Nachricht an und fragt.
- **Bilder, fremde PDFs und Word-Dateien sind gesperrt**, bis der Nutzer sie einzeln freigibt. Statt ihrer liegt dort eine leere Fläche gleicher Größe. Das fertige PDF des Projekts und `.git` bekommt Claude nie.
- **Die Grenze setzt Claude Code selbst** (`blockReadsOutsideWorkingDirectories`, ab 2.1.314), ohne Rückfrage und auch über Verknüpfungen. Ausprobiert. Für Programme gilt sie unter Windows nicht, deshalb hat Claude keine: kein Terminal, keine Websuche, keine eigenen Einstellungen, Skills oder Server des Nutzers. Texwell prüft jede Anfrage noch einmal selbst und beendet Claude, falls doch etwas durchkommt.
- **Das eingebettete Terminal entfällt.** Es ließe sich nicht begrenzen. Die Anmeldung läuft in einem eigenen Fenster.
- **Darf ein Projekt Programme starten, ist Claude gesperrt.** Über `shell-escape` käme es an alles.
- **Das PDF für Claude setzt Texwell getrennt und nur mit pdfLaTeX.** TeX Live 2026 hat die Sperre `openin_any` abgeschafft, `\input{C:/…}` liest also jede Datei. Texwell prüft deshalb nach jedem Durchgang, was TeX gelesen hat, und verwirft alles bei einem fremden Pfad. Bei XeLaTeX und LuaLaTeX ist diese Liste nicht vollständig, dort bekommt Claude nur den Text.
- **Claudes Änderungen kommen nach jedem Schritt zurück.** Haben beide dieselbe Datei geändert, führt Texwell sie zusammen, bei derselben Stelle fragt es.
- **Alte Unterhaltungen werden nicht fortgesetzt**, in ihnen stehen echte Namen.
- **Was bleibt:** Claude Code schickt die E-Mail-Adresse des Claude-Kontos von sich aus mit. Bilder und PDFs, die der Nutzer anhängt, gehen unverändert hinaus. Und wer im Text umschrieben wird, ohne dass ein Name fällt, bleibt erkennbar.

## Projekt „Erste Schritte“ (01.01.2027)

Wunsch des Nutzers: Die Startseite soll nie leer sein.

- **Texwell bringt eine kurze Anleitung als Projekt mit**, samt fertigem PDF. So zeigt die Vorschau auch ohne LaTeX etwas, und ausprobieren lässt es sich gleich.
- **Sie liegt im Arbeitsordner** wie jedes andere Projekt. Vorhandenes wird nie überschrieben.
- **Sie erscheint einmal bei jedem**, ganz unten in der Liste, danach nur, wenn die Liste sonst leer wäre. Wer sie entfernt, sieht sie also nicht wieder, solange es andere Projekte gibt.

## Installer, Kapitelwahl und größere Startseite (01.01.2027)

Wünsche des Nutzers.

- **Der Installer liegt öffentlich unter Releases**, immer unter derselben Adresse. GitHub baut ihn bei jedem Push auf `main` neu. Er ist nicht signiert, Windows warnt deshalb. Ein Zertifikat kostet Geld.
- **Die Vorbehalte zum Weitergeben gelten weiter:** das Claude-Zeichen und die Regeln von Anthropic zum Abo, siehe „Startseite, Vorlagen und Chat“. Der Nutzer entscheidet, an wen er Texwell gibt.
- **Die Tests auf GitHub sind ausgesetzt**, getestet wird lokal. Von Hand starten geht weiter.
- **Beim Ableiten lassen sich die Kapitel wählen.** Vorgabe ist eines, an dem möglichst alle Ebenen zu sehen sind, dazu Übliches wie Zusammenfassung oder Vorwort. Wer danach neu wählt, verliert Änderungen am Gerüst, Texwell fragt vorher.
- **„Als Vorlage speichern“ im Menü am Projektnamen** sichert den jetzigen Stand mit Text und Namen. „Vorlage ohne Inhalt ableiten“ steht darunter.
- **Mehrere Verfasser** erkennt Texwell auch in Befehlen wie `\AutorEins` und in Tabellen mit Spalten für Name und Matrikelnummer.
- **Startseite, Vorschauen und Vorlagen nutzen mehr vom Fenster** und stehen in der Mitte.
- **Keine Auslassungspunkte mehr** an Knöpfen, Menüs und Meldungen.

## Vorlagen aus Projekten (31.12.2026)

Wünsche des Nutzers.

- **Eine Vorlage entsteht aus einem Projekt**: Text und Namen der Überschriften fallen weg, Aussehen, eigene Befehle, Verzeichnisse und Erklärung bleiben. Danach sieht der Nutzer das Gerüst durch und ändert es selbst oder mit Claude.
- **Das Deckblatt bleibt, wie es ist**, auch mit Universität, Fachgebiet, Betreuenden und Bildern. Ersetzt werden nur Name, Titel, Datum, Matrikelnummer und Kontaktdaten des Verfassers.
- **Eigene Befehle werden durchsucht.** Steckt dahinter eine Überschrift, etwa `\mychapter`, behandelt Texwell sie wie `\chapter`.
- **Die Dateien liegen danach aufgeräumt:** `main.tex`, daneben `kapitel/`, `bilder/` und `literatur.bib`. Namen von Kapitel- und Literaturdateien verraten sonst oft Thema oder Personen.
- **Das Ableiten läuft ohne Claude auf dem PC.** Claude bekommt erst das durchgesehene Gerüst, nie das Projekt, und Texwell fragt davor. Es hat keine Werkzeuge und antwortet mit Ersetzungen, die Texwell ganz oder gar nicht umsetzt.
- **Texwell erkennt nicht alles.** Deshalb zeigt „Das steht noch darin“ jeden verbliebenen Text.
- **In der Oberfläche heißt es „Vorlage“**, das Wort des Nutzers, im Code weiter `layout`. Ersetzt den Eintrag darunter.
- **Leeres Projekt und eigene Angaben stehen oben, die Vorlagen darunter**, dort lassen sich auch neue hinzufügen.
- **ZIP und Word liegen auf der Startseite unter „Importieren“.** „Ordner öffnen“ bleibt ein eigener Knopf.
- **Eine bearbeitete Vorlage aus fertigen Dateien** ersetzt die alte, die in den Papierkorb kommt.

## Startseite, neues Projekt und Layouts (31.12.2026)

Wünsche des Nutzers.

- **Ein Klick auf ein Projekt zeigt sein letztes PDF und die wichtigsten Daten**, ein Doppelklick oder „Öffnen“ öffnet es. Angesehen werden nur Projekte aus der Liste.
- **„Neues Projekt“ ist ein Knopf**: erst der Name, dann „Konfigurieren“. Dort stehen „Leeres Projekt“, die eigenen Layouts und „Eigene Angaben“. Die mitgelieferten Vorlagen sind bis auf „Leeres Projekt“ weg.
- **Nur Ausgefülltes landet im Dokument.** Alles andere bleibt, wie LaTeX es vorgibt. Texwell erzeugt daraus KOMA-Script für pdfLaTeX: `layout.tex` mit dem Aussehen, `main.tex` mit dem Inhalt.
- **„Layout“ statt „Vorlage“** in der Oberfläche. Gespeichert werden sie wie bisher als Ordner, die Angaben liegen als `.texwell-layout.json` daneben. Layouts aus fertigen Dateien gibt es weiter, sie lassen sich nur nicht im Formular bearbeiten.
- **Claude füllt dieselben Felder aus wie der Nutzer** und schreibt kein eigenes LaTeX, außer im Feld für eigene Zeilen. So lässt sich alles danach von Hand ändern, und Ungültiges fällt weg, bevor es ins Dokument kommt.
- **Claude läuft dafür einmalig, ohne Werkzeuge und in einem leeren Ordner.** Es sieht kein Projekt und braucht deshalb keine Zustimmung wie im Chat. Titel, Name, Betreuung und Matrikelnummer aus den Feldern schickt Texwell nicht mit.
- **Die Vorschau setzt echtes LaTeX mit einem Beispieltext**, kurz nach der letzten Änderung und in einem eigenen Ordner.

## Claude erst nach Zustimmung (31.12.2026)

Wunsch des Nutzers.

- **Bis zur Zustimmung läuft kein Claude für das Projekt**, auch nicht im Hintergrund, im Terminal oder für den Verbrauch. Gefragt wird beim Klick auf den Claude-Knopf, nicht erst beim Absenden. „Auswahl an Claude“ und „Fehler an Claude“ stellen dieselbe Frage.
- **Die Meldung sagt, dass Claude das gesamte Projekt lesen kann** und dass Namen und Matrikelnummern vorher heraus sollten. Texwell entfernt sie nicht selbst.
- **Auch der Rust-Teil lehnt ab**, falls die Oberfläche einmal einen Weg übersieht. Das Terminal startet nur noch im offenen Projekt.
- **Alte Zustimmungen gelten nicht mehr**, der Hinweis fehlte damals. Texwell fragt in jedem Projekt einmal neu.
- **Zurücknehmen beendet Claude sofort**, im Chat und im Terminal.

## PDF im eigenen Fenster, Claude als Reiter (31.12.2026)

Wünsche des Nutzers.

- **Das PDF lässt sich in ein eigenes Fenster lösen**, für einen zweiten Bildschirm. Es ist ein echtes Fenster von Windows mit eigener kleiner Oberfläche. Das Hauptfenster schickt ihm, was es wissen muss, und führt Sprünge in den Text aus.
- **Nicht das Popout von Dockview:** Das ist ein Browserfenster, dem unsere Fensterleiste und das Merken der Lage fehlen.
- **Schließen dockt wieder an**, an die alte Stelle. Mit dem Projekt geht das Fenster mit zu und beim nächsten Öffnen wieder auf, dort, wo es lag. Beim ersten Mal erscheint es auf dem Bildschirm, auf dem Texwell nicht liegt. Fehlt der gemerkte Bildschirm, kommt es auf einen vorhandenen.
- **Alt+Eingabe holt das PDF-Fenster nach vorn**, der Cursor bleibt aber im Text. Ein Doppelklick im Text zeigt die Stelle nur an.
- **Das PDF-Fenster hat nur die Rechte, die es braucht** (`capabilities/pdf.json`).
- **Claude lässt sich als Reiter andocken**, zuerst ganz rechts. Vorgabe bleibt die Ebene. Gemerkt wird das pro Projekt, mit der Anordnung. Sitzung, Eingabe, Anhänge und Terminal ziehen dabei um, sie starten nicht neu.
- **Als Reiter blendet der Claude-Knopf nicht aus**, er holt Claude nur nach vorn. Das X am Reiter macht daraus wieder die Ebene.

## Word-Dateien als Projekt (31.12.2026)

Wunsch des Nutzers: `.docx` samt Bildern als sauberes LaTeX-Projekt öffnen.

- **Pandoc 3.15 liest die Word-Datei** (GPL-2.0-or-later). Es läuft als eigenes, unverändertes Programm und ist nicht Teil von Texwell. Beim ersten Mal fragt Texwell, lädt 46 MB von GitHub und vergleicht die Prüfsumme. Es liegt unter `%LOCALAPPDATA%\de.texwell.app\pandoc`, rund 250 MB. Ein vorhandenes Pandoc ab 3.15 wird mitbenutzt.
- **Das LaTeX schreibt Texwell selbst.** Pandoc liefert nur den zerlegten Text. Seine eigene LaTeX-Ausgabe enthält viele Hilfsbefehle und Nummern als festen Text.
- **LaTeX nummeriert neu.** „Abbildung 3:“ fällt aus der Beschriftung weg, Querverweise werden zu `\ref`, auch von Hand getippte.
- **Ab drei Überschriften der obersten Ebene und 2500 Wörtern** entstehen Kapitel mit eigenen Dateien (`scrreprt`), sonst eine einzige Datei (`scrartcl`).
- **EMF, WMF, GIF, BMP und TIFF zeichnet Windows als PNG** (GDI+ über `windows-sys`), Vektorgrafiken mit 400 dpi. Geht das nicht, steht dort ein Platzhalter.
- **Kein Zugriff auf Netz oder andere Dateien:** Pandoc läuft mit `--sandbox`, die Bilder holt Texwell selbst aus der Word-Datei. Nur verknüpfte Bilder ruft es nicht ab.
- **Was fehlt, steht oben in der `main.tex`** und kurz als Hinweis: SmartArt, Diagramme, gezeichnete Formen, Kommentare, zugeschnittene Bilder, unbekannte Zeichen. Literaturangaben aus Zotero, Citavi oder Word bleiben normaler Text.

## Fehler: genaue Stelle, kleine halten nichts auf (31.12.2026)

Wünsche des Nutzers.

- **Ein Klick auf eine Meldung markiert die Ursache**, nicht die Zeile, in der TeX sie bemerkt. Das ist oft erst das Ende der Tabelle, der Formel oder das Literaturverzeichnis. Texwell vergleicht dafür den Ausschnitt aus dem Protokoll mit den Dateien des Projekts, auch mit den `.bib`-Dateien und eigenen Befehlen. Findet es nichts Passendes, bleibt es bei der Zeile von TeX.
- **Über kleine Fehler geht LaTeX hinweg, und das neue PDF erscheint**, wie bei Overleaf. Klein ist, was höchstens ein Zeichen oder einen Befehl kostet: falsches `&`, fehlendes `$`, unbekannter Befehl, doppelte Hochstellung. Sie stehen als „kleiner Fehler“ in der Liste. Bei allem anderen und ab 26 Fehlern bleibt das letzte gute PDF.
- **Der Preis:** Ein Durchgang mehr beim ersten Mal, damit Verweise stimmen. Und im PDF kann etwas fehlen, darauf weist die Liste hin.
- **Nur das `&` in Quellen berichtigt Texwell selbst**, und nur beim Setzen, nicht in der Datei. Dort ist die Bedeutung eindeutig („Wiley & Sons“). Gemeldet wird es trotzdem, weil es anderswo fehlen würde. Bei einem fehlenden `$` oder unbekannten Befehl müsste Texwell raten.

## Hauptdatei im Unterordner (31.12.2026)

- **Pfade zählen ab dem Ordner der Hauptdatei und ab dem Projektordner.** Ein importiertes Projekt des Nutzers mischt beides und brach sonst in der ersten Zeile ab. Gibt es eine Datei an beiden Orten, gewinnt die neben der Hauptdatei.
- **TeX läuft weiter im Ordner der Hauptdatei** und bekommt den Projektordner als zusätzlichen Suchpfad. Liegt die Hauptdatei ganz oben, ändert sich nichts.
- **Biber braucht dafür eine eigene Angabe**, wenn der Pfad einer Quelle Umlaute hat. Sie entfällt, wenn es eine `.bib`-Datei an beiden Orten gibt, weil Biber sonst die falsche nähme.

## Fenster, Argumente, Diagramme und Claude (30.12.2026)

Alles Wünsche des Nutzers.

- **Keine eigene Titelleiste von Windows mehr**, wie in VS Code. Minimieren, Maximieren und Schließen stehen rechts in der Kopfleiste, an freien Stellen lässt sich das Fenster ziehen. Der Preis: Beim Zeigen auf „Maximieren“ erscheint die Layoutauswahl von Windows 11 nicht. Windows+Z, Windows+Pfeile und Ziehen an den Rand gehen.
- **Argumente auf neuen Zeilen stehen unter dem ersten Argument**, beim Formatieren und mit der Eingabetaste. Steht die Klammer sehr weit rechts, bleibt es beim normalen Einzug. Geprüft am Projekt des Nutzers: Alle 69 Seiten sind Bildpunkt für Bildpunkt gleich.
- **Die Statusleiste zeigt immer, ob die offene Datei formatiert ist**: „Formatiert“, „Formatieren“ zum Anklicken oder „Nicht formatierbar“, wenn etwa ein `\end` fehlt. Erst erschien nur der Knopf bei Bedarf, dann war nicht zu erkennen, ob es ihn gibt. In den Einstellungen abschaltbar, für alle Projekte.
- **Jedes Diagramm hängt nur an den Dateien, die es benutzt.** Vorher galt: Bindet eines ein Bild ein, hingen alle an jedem Bild und PDF im Projekt. Ein Commit schreibt das PDF des Dokuments neu, danach wurden alle gezeichnet. Das passierte dem Nutzer beim Einrücken, das Einrücken selbst war nicht schuld. Steht ein Dateiname nicht ausgeschrieben da, zählen weiter alle dieser Art.
- **Einrücken und Umbrechen zeichnen nichts neu**, ebenso eine Datei, die mit gleichem Inhalt neu geschrieben wurde. Das PDF aus dem Commit löst auch keinen Lauf mehr aus.
- **Ein geändertes Diagramm merkt sich Texwell nebenher**, nach dem guten Lauf und in einem eigenen Ordner. Vorher hielt das den nächsten Lauf auf, gemessen rund 10 s.
- **Das Claude-Fenster ist so tief wie sein Inhalt** und fährt weich aus, höchstens bis zur bisherigen Tiefe. Die Breite lässt sich am linken Rand ziehen, die Tiefe am unteren, sobald die Grenze erreicht ist. Beides bleibt gemerkt und gilt für alle Projekte, Doppelklick stellt zurück.
- **Im Chat gelten Schrift und Größe der übrigen App**, auch im Eingabefeld.
- **Senden und Abbrechen sind im Orange von Claude.** Unter dem Feld stehen ein Plus, das aktive Modell und was Claude darf. Im Plus liegen Anhängen, neue Unterhaltung und Terminal.
- **Ein Ring rechts daneben zeigt, was vom Abo verbraucht ist**, ab 0 % gezählt wie in Claude Code (Wunsch des Nutzers), ein Klick beide Limits genauer. Texwell fragt das Claude Code selbst (`get_usage`), ohne Nachricht und ohne Zugangsdaten zu lesen. Die Frage steht in keiner Anleitung. Ändert sie sich, fehlt nur die Anzeige.

## Übersicht im Editor (30.12.2026)

Wunsch des Nutzers: Der Code soll leichter zusammenzuhalten sein, wie in VS Code.

- **Feine Linien verbinden Anfang und Ende** von Umgebungen, mehrzeiligen Klammern und Formeln. Die um den Cursor ist kräftiger, ihr `\begin` und `\end` sind hinterlegt.
- **Klammern haben je nach Tiefe eine andere Farbe**, die äußersten sind blasser als der Text.
- **Umbrochene Zeilen bleiben eingerückt**, Überschriften sind fett.
- **Vor Überschriften ist Platz mit einer Wellenlinie**, Wunsch des Nutzers, die gerade Linie war zu unauffällig. Sie ist grau und fein wie in Claude Code, vor Kapiteln und Abschnitten über die ganze Breite, vor Unterabschnitten kurz. Darunter bleibt nur Platz. Es ist keine Leerzeile, die Zeilennummern zählen durch.
- **Umgebungen und Abschnitte lassen sich einklappen**, mit dem Pfeil neben der Zeilennummer.
- **Alles ist nur gemalt.** Datei, Syntaxfarben und Kopiertes bleiben, wie sie sind. In die Zwischenablage kommt reiner Text, auch der aus eingeklappten Stellen.
- **Eigene Lösung** statt eines Zusatzpakets: Fertige Linien richten sich nach dem Einzug, bei LaTeX zählen aber `\begin` und `\end`.

## Git-Reiter mit Graph (30.12.2026)

Wünsche des Nutzers.

- **Der Commit steht oben**, über der Dateiliste. Bei vielen Dateien war er vorher nicht zu sehen.
- **Rechts steht der Graph der Commits**, die Änderung einer Datei erst nach einem Klick auf sie. Vorher stand dort ungefragt die erste Datei, meist die `.gitignore`. Nur Konflikte öffnen sich weiter von selbst.
- **Der Graph zeigt den jetzigen Zweig und sein Gegenstück auf GitHub**, höchstens 100 Commits. Gezeichnet wird er wie in der Historie. Was auf GitHub neu ist, erscheint erst nach einem Pull, Texwell fragt dort nicht von selbst nach.

## Kompilieren: Zeitpunkt und Tempo (29.12.2026)

Wunsch des Nutzers: nicht sofort loslaufen, und ein geändertes Wort soll schneller im PDF sein.

- **Kompiliert wird in Schreibpausen.** Die nötige Ruhe ist halb so lang wie der letzte Lauf, mindestens 1,5 s und höchstens 4 s. Strg+S startet sofort, ein Klick aus dem Text fast sofort.
- **Bei Halbfertigem wartet Texwell bis zu 15 s**: offene Formel, Klammer oder Umgebung, leeres `\ref{}`, offene Vorschlagsliste. Danach kompiliert es trotzdem, damit der Fehler zu sehen ist. Was beim letzten Lauf schon offen war, hält nicht mehr auf.
- **Ein automatischer Lauf bricht erst ab, wenn er ein PDF gezeigt hat.** Sonst käme beim Schreiben nie eines zustande. Läufe von Hand ersetzen den laufenden sofort.
- **Der geladene Vorspann wird als TeX-Format gespeichert**, nebenher nach einem guten Lauf, rund 10 MB pro Dokument. Spart am Projekt des Nutzers 2 s pro Durchgang. Nur mit pdfLaTeX, die anderen können ihre Schriften nicht speichern.
- **Was ein Format still verlieren würde, schließt Texwell aus**: eigene Verläufe, Bilder oder Farben im Vorspann, Register, Glossare, `glyphtounicode`. Dann läuft alles wie bisher. Fertige Verläufe aus TikZ und `tcolorbox` legt es beim Start neu an. Scheitert der erste Lauf mit einem neuen Format, wiederholt Texwell ihn ohne.
- **Hat sich nur Text geändert, läuft TeX direkt statt über latexmk.** Sind danach alle Hilfsdateien gleich, ist das PDF fertig. Sonst übernimmt latexmk. Spart 0,8 s.
- **Gemessen am Projekt des Nutzers** (69 Seiten): ein geändertes Wort 5,1 bis 5,6 s statt rund 8 s. Alle Seiten sind Bildpunkt für Bildpunkt gleich.
- **Der Preis:** Warnungen aus dem Vorspann fehlen in der Liste, solange das Format benutzt wird.

## Meilenstein 6 und 7, Git und Feinschliff (29.12.2026)

- **Zotero entfällt vorerst**, der Nutzer verwendet es nicht. `\cite{` sucht stattdessen in den `.bib`-Dateien des Projekts.
- **Texwell ruft das installierte Git auf**, ohne neue Abhängigkeit. Anmelden übernimmt der Git Credential Manager, Texwell sieht keine Zugangsdaten. Adressen mit Passwort darin lehnt es ab.
- **Das aktuelle PDF kommt mit in den Commit**, Wunsch des Nutzers. Es liegt als `main.pdf` neben der Hauptdatei. Git behält jede Fassung in der Geschichte, bei einem großen Projekt also rund 7 MB pro Commit. Deshalb lässt es sich abwählen. Liegt dort schon ein PDF, das nicht von Texwell stammt, fragt es vorher.
- **Pull führt zusammen, statt die Geschichte umzuschreiben.** Vorher entsteht ein Stand in der Historie. Bei Konflikten wählt der Nutzer Stelle für Stelle oder nimmt den Pull zurück.
- **Kein pauschales `*.log` in der `.gitignore`**, es könnten Messdaten sein.
- **Restrisiko:** Die `.git/config` eines fremden Ordners kann Programme eintragen, die Git startet. Aus ZIP-Dateien packt Texwell `.git` nicht aus.
- **Formatieren mit Strg+Alt+F**, Wunsch des Nutzers. Eigene Lösung statt `latexindent`: Sie wirkt sofort im Editor mit Rückgängig und Cursor an seinem Platz, geht ohne TeX Live und stellt sicher, dass sich nur Leerraum ändert. Fehlt eine Klammer oder ein `\end`, formatiert Texwell nicht, sondern springt zur Stelle. Geprüft an vier Projekten, darunter das große des Nutzers: Der Text im PDF war vorher und nachher gleich.
- **Von Hand eingerückte Fortsetzungen in Formeln und Zeichnungen** bleiben eine Stufe tiefer. Sonst gingen Umbrüche verloren, die beim Lesen helfen.
- **Fachwörter und Namen** aus Mathe, Physik und Technik kennt Texwell selbst, auch gebeugt. Bei Zusammengesetztem wie „Lyapunov-Exponent“ fragt es LTeX+ nach den einzelnen Teilen. Am Projekt des Nutzers und den Vorlagen blieb von 43 falschen Funden einer.
- **„Hier ignorieren“ gilt für eine Stelle**, Wunsch des Nutzers. Erkannt wird sie an Regel, Wortlaut und den Wörtern daneben. So bleibt sie ignoriert, wenn sich anderswo etwas ändert. In den Einstellungen lässt es sich zurücknehmen.
- **Das Speicherzeichen steht neben dem Projektnamen** statt in der Statusleiste, Wunsch des Nutzers.
- **Version 0.7.0**, weil noch Verbesserungen kommen.

## Meilenstein 5, Claude (29.12.2026)

- **Gesichert wird vor jeder Nachricht**, nicht erst vor der ersten Änderung. Darf Claude ohne Rückfrage ändern, käme ein Stand sonst zu spät. Hat sich nichts geändert, entsteht kein neuer. Hat der vorhandene weder Namen noch Anlass, heißt er dann „Vor Claude: …“.
- **Nach jeder Antwort mit Änderungen entsteht ein zweiter Stand** („Claude: …“). Der Vergleich im Chat ist der Unterschied zwischen beiden. So zählt auch, was Claude über Programme ändert, und nicht nur, was es ankündigt.
- **Die Meldung „Stand vor der Bearbeitung in der Historie gesichert“** steht im Chat vor der ersten Änderung, nicht bei jeder Frage. Wunsch des Nutzers.
- **Zurücksetzen geht pro Datei und pro Antwort**, der übrige Text bleibt. Wurde eine der Dateien auch außerhalb der Antwort geändert, fragt Texwell vorher.
- **Lässt sich nicht sichern, geht die Nachricht trotzdem hinaus**, mit einem deutlichen Hinweis im Chat.
- **Auch das Terminal wird gesichert**, beim Öffnen und beim Zurückwechseln. Eigene Änderungen in dieser Zeit stehen mit in der Liste.
- **Auswahl und Fehler werden Anhänge** im Eingabefeld statt langer Text darin. Im Terminal kommen sie als eingefügter Text an.
- **Rechtsklick auf markierten Text zeigt ein eigenes Menü** ohne „Einfügen“: WebView2 fragt vor dem Lesen der Zwischenablage nach. Strg+V geht wie immer.

## Meilenstein 4, Sprache (29.12.2026)

- **LTeX+ 19.0.0** (MPL-2.0) samt eigenem Java, einmal geladen nach `%LOCALAPPDATA%\de.texwell.app\ltex`. Vorher fragt Texwell, danach vergleicht es die Prüfsumme. Kein Text verlässt den PC.
- **Ein Wörterbuch für alle Projekte und Sprachen**, Wunsch des Nutzers. Abgeschaltete Regeln gelten ebenso überall. Beides filtert Texwell selbst, dadurch wirkt es sofort und lässt sich in den Einstellungen zurücknehmen.
- **Erstmal nicht so streng**, Wunsch des Nutzers. Geschmacksfragen kommen erst mit „Auch Stil prüfen“.
- **`english` heißt US-Englisch**, Wunsch des Nutzers. Britisch, Österreich und Schweiz stehen pro Projekt zur Wahl. Sonst gilt die Hauptsprache aus `babel` oder `polyglossia`, ohne beides zählen häufige Wörter. Dokumente in anderen Sprachen bleiben ungeprüft.
- **Die Sprache steht auch in der Statusleiste** zur Wahl, Wunsch des Nutzers. Rechtsklick auf ein unterstrichenes Wort zeigt dieselbe Karte wie ein Klick, samt „Zum Wörterbuch hinzufügen“.
- **Texwell bestimmt die Sprache, nicht LTeX+.** LTeX+ kennt nur die einzelne Datei, in Kapiteln fehlt `babel`. Die Zeile wird vor der Prüfung durch Leerzeichen ersetzt. Mit `\foreignlanguage` und `otherlanguage` markierte Stellen prüft LTeX+ in ihrer Sprache.
- **Falsche Funde verwirft Texwell**: kleingeschriebene Wörter nach Formeln und Umgebungen, Tiefgestelltes wie `_\text{max}`, `$n$-te`, Grammatik mitten in Befehlen. Ausprobiert an einem echten Projekt des Nutzers: Vorher 123 Funde in 12 Dateien, viele davon rund um Formeln. Danach blieben in den geöffneten Kapiteln 26, davon 25 von der Rechtschreibprüfung, meist Fachwörter. Der Preis: Ein echter Großschreibfehler direkt nach einem Befehl fällt nicht auf.
- **1 GB für Java** (`-Xmx1g`, einfache Speicherbereinigung). Gemessen: rund 1,1 GB im Betrieb statt 1,7 GB. Mit 768 MB wird es bei zwei Sprachen langsam, mit 512 MB bricht es ab. Java startet erst mit der ersten LaTeX-Datei und endet, wenn das Projekt geschlossen wird.
- **Tempo in der fertigen App**: bis zu den ersten Funden rund 20 s, weitere Kapitel 1 bis 2 s, nach dem Tippen etwa eine Sekunde.
- **Geprüft werden nur offene Dateien**, die vor dem Nutzer zuerst. Vorspann-Dateien ohne Text lässt Texwell aus.

## Meilenstein 3, Historie (29.12.2026)

- **Zurückgehen ohne neuen Stand, Weiterarbeiten beginnt einen Ast.** Wunsch des Nutzers, dargestellt wie die Äste bei GitHub. Die Linie, auf der man arbeitet, liegt immer links. Der verlassene Stand bleibt und lässt sich genauso wieder holen.
- **50 Stände statt 48 Stunden**, Wunsch des Nutzers. Benannte zählen nicht mit und bleiben immer. Fällt ein Stand weg, hängen seine Nachfolger am Stand davor.
- **Ein Stand ist ein Arbeitsschritt, kein einzelnes Wort.** Er entsteht nach 5 Minuten Pause, beim Durchschreiben nach 20 Minuten, dazu beim Öffnen und Schließen. Voraussetzung sind 20 geänderte Wörter oder eine neue, gelöschte oder nicht lesbare Datei. Kleineres sammelt sich an und kommt spätestens nach einem Tag dazu. Vor dem Zurückgehen wird immer gesichert.
- **Beim Zurückgehen kommen später entstandene Dateien in den Papierkorb.** Vom Nutzer nicht ausdrücklich bestätigt, aber sonst sähe das Projekt nicht aus wie damals.
- **Nicht dabei:** Hilfsdateien von LaTeX (nur wenn die gleichnamige `.tex` daneben liegt, sonst könnte `messung.log` fehlen), Dateien über 50 MB, alles über 2 GB pro Projekt. Der Reiter nennt sie. Beim Zurückgehen bleiben sie, wie sie sind.
- **Gespeichert unter `%LOCALAPPDATA%\de.texwell.app\historie`**, jeder Inhalt nur einmal, benannt nach seiner Prüfsumme (`sha2`, MIT/Apache). So fällt ein beschädigter Stand auf, bevor er etwas überschreibt. Die Historie hängt am Pfad des Ordners: Wird er verschoben oder umbenannt, beginnt sie neu.
- **Vergleich mit `@codemirror/merge`** (MIT), nebeneinander, im schmalen Slot untereinander. Bilder stehen nebeneinander, bei PDFs gibt es keinen Vergleich.
- **Ersetzen im ganzen Projekt** legt davor und danach einen Stand an und lässt sich darüber zurücknehmen.
- **Gemessen** an 332 Dateien mit 120 MB: erster Stand rund 5 s im Hintergrund, danach 0,04 s.

## Zuschneiden, Export und Hinweise (29.12.2026)

Alles Wünsche des Nutzers.

- **PDFs werden immer selbst geändert, auch bei mehreren Seiten.** Ersetzt das SVG daneben. Gezeichnet wird auf einer Seite, die anderen bleiben unberührt. Die Rückfrage vor dem Überschreiben ist weg, dafür gibt es neben „Speichern“ „Als Kopie speichern“.
- **Zuschneiden als eigene Ansicht** für PDF, PNG und JPEG. Bei PDFs lassen sich dort auch Seiten weglassen. Text und Schriften bleiben dabei echt, anders als beim Zeichnen.
- **`lopdf` 0.48** (MIT) für die Seiten. Es ändert das vorhandene PDF, statt es neu zu erzeugen. Weggelassene Seiten sind wirklich aus der Datei entfernt. Bei einem Rahmen ist der Rest der Seite dagegen nur verdeckt, wie in anderen Programmen auch.
- **Geschützte PDFs lehnt Texwell ab**, statt den Schutz beim Speichern still zu entfernen.
- **Bilder schneidet die Oberfläche selbst zu**, ohne Zusatzpaket. PNG bleibt verlustfrei, JPEG wird mit Qualität 95 neu gespeichert. Die Auflösung in dpi bleibt, weil LaTeX daraus die Größe bestimmt.
- **Exportiert wird über den Dialog von Windows**, als PDF oder SVG. Bei mehreren Seiten die gerade gezeigte. Außerhalb des Projekts schreibt Texwell nur Dateien mit diesen beiden Endungen.
- **Hinweise erscheinen unten rechts über allem** und verschwinden von selbst. Fragen zu einer Datei, etwa bei einem Konflikt, liegen unten im Reiter und bleiben, bis sie beantwortet sind.

## Dateimenü, Speichern von Hand und Größe (29.12.2026)

Alles Wünsche des Nutzers.

- **Bearbeiten, Duplizieren und Löschen über drei Punkte im Dateibaum.** Ersetzt „Zeichnen“ oben rechts. „Neue Zeichnung“ steht im Rechtsklick-Menü.
- **Zeichnungen speichert nur der Nutzer**, Text weiterhin Texwell. Ungespeichertes zeigt ein Punkt im Reiter. Es liegt zusätzlich als Entwurf bereit, ein Absturz kostet also nichts. Kompiliert wird mit dem gespeicherten Stand.
- **Größe der App in 5-%-Schritten** über den Zoom von WebView2, von 50 bis 200 %.
- **Die Leiste des PDFs liegt in der Zeile seines Reiters.** Das spart eine Zeile.
- **Links in der Statusleiste** steht immer der Kompilierstand (drehender Kreis, grüner Haken, roter Punkt), daneben Datei und Überschrift am Cursor.

## Zeichnen, Leisten und Suche (29.12.2026)

Alles Wünsche des Nutzers.

- **Eigenes Zeichenwerkzeug auf dem echten SVG** statt eines großen Fremdpakets. Was in der Datei steht und Texwell nicht kennt, bleibt so erhalten. Jede Aktion ändert den Text im Dokument des Editors. Dadurch gelten Konflikte, Entwürfe und Rückgängig ohne eigene Lösung.
- **PDF bearbeiten heißt: eine Seite wird zu SVG.** Das macht `pdftocairo` aus TeX Live (Paket `wintools`). Schrift wird dabei zu Formen, lässt sich also verschieben und färben, aber nicht umschreiben.
- **SVG zu PDF druckt WebView2** in einem unsichtbaren Fenster ohne Rechte. Das Ergebnis ist ein echtes Vektor-PDF mit eingebetteten Schriften. WebView2 rundet die Seite auf Bildpunkte, Texwell setzt danach das genaue Maß. Dafür `webview2-com` (MIT) und `windows-core` (MIT/Apache), beide ohnehin Teil von Tauri.
- **Die Eigenschaften stehen unter der Zeichenfläche.** Oben würde die Leiste beim Auswählen ihre Höhe ändern und die Zeichnung mitten im Ziehen verschieben.
- **Dateien, Gliederung und PDF lassen sich nicht mehr einklappen.** Ersetzt die Umschalter in der Kopfleiste.
- **Statusleiste unten**: Kompilieren mit Fortschritt, Fehler, Cursor, Wörter, Hauptdatei, Speicherstand. Die Fehlerliste klappt darüber auf statt im PDF.
- **Der Fortschritt ist geschätzt.** Gezählt werden die Seiten, die TeX meldet, gemessen am Umfang des letzten Laufs. Wie viele Durchgänge kommen, ist vorher unbekannt, deshalb füllt jeder 70 % vom Rest. Beim allerersten Lauf läuft der Balken ohne Zahl.
- **Gesucht wird dort, wo man sucht:** über dem Dateibaum, im Editor und über dem PDF.

## Startseite, Vorlagen und Chat (29.12.2026)

Alles Wünsche des Nutzers. Chat und Vorlagen sind dafür aus Meilenstein 5 und 7 vorgezogen.

- **Claude als Chat statt nur als Terminal.** Texwell startet das unveränderte Claude Code mit `-p` und JSON-Zeilen in beide Richtungen. Ausprobiert mit Version 2.1.358 und dem Abo: Bilder, PDFs, Rückfragen, Freigaben, Abbrechen, Zwischenrufe, Modell- und Moduswechsel, Fortsetzen.
- **Zwei Vorbehalte.** Wie Freigaben über `--permission-prompt-tool stdio` laufen, steht nicht in der Anleitung von Anthropic. Ein Update kann es ändern, dann hilft das Terminal. Und die Regeln (code.claude.com/docs/en/legal-and-compliance) verbieten Produkten, das Abo ihrer Nutzer mitzubenutzen. Die eigene Nutzung des unveränderten Programms erlauben sie, zu einer selbst gebauten App nur für sich sagen sie nichts ausdrücklich. **Texwell mit diesem Chat deshalb nicht an andere weitergeben, ohne das zu klären.**
- **Das Terminal bleibt als zweite Ansicht**, mit `--resume` für dieselbe Unterhaltung. Nur dort gehen `/login` und einige andere Befehle.
- **Texwell fragt einmal pro Projekt**, ob Claude dort arbeiten darf. Mit `-p` entfällt die Vertrauensfrage von Claude Code, und ein Ordner kann Einstellungen enthalten, die Programme starten. Die Antwort liegt in den Einstellungen der App.
- **„Immer erlauben“ gilt nur für die Sitzung.** Claude Code schlägt vor, die Regel ins Projekt zu schreiben. Das ändert Texwell ab.
- **Antworten werden aus einzelnen Elementen aufgebaut, nie als HTML.** So kann nichts darin ein Skript starten. Zerlegt wird der Text mit `marked` 18 (MIT).
- **Word und andere Formate** liegen als Kopie unter `%LOCALAPPDATA%\de.texwell.app\anhaenge`, Claude bekommt den Pfad. Nach einer Woche räumt Texwell sie weg.
- **Das echte Claude-Zeichen am Claude-Knopf**, Wunsch des Nutzers. Es ist eine Marke von Anthropic und steht nur dort, nicht als Zeichen von Texwell. Vor einer Weitergabe der App klären.
- **Die Gliederung zeigt immer das ganze Dokument**, auch wenn ein Kapitel offen ist. Sonst wechselte sie bei jedem Sprung. Was in anderen Dateien steht, ist blasser.
- **Vorlagen sind normale Ordner** unter `%APPDATA%\de.texwell.app\vorlagen`. ZIP-Dateien liest `zip` 9 (MIT). Pfade, die aus dem Zielordner führen, lehnt Texwell ab.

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

**Claude im schmalen Panel: erledigt.** Der Chat ersetzt das Terminal als Hauptansicht und passt sich jeder Breite an.

## Aus der Machbarkeitsprüfung (28.12.2026)

- **Jahreswechsel bei TeX Live:** Sobald die nächste Ausgabe erscheint, auf das eingefrorene Archiv des installierten Jahres umstellen. Ein Wechsel ist eine Neuinstallation daneben und passiert nur auf Wunsch.
- **Claude im Vollbildmodus** (`CLAUDE_CODE_NO_FLICKER=1`) hält das Eingabefeld unten fest. `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` hilft gegen Textreste unter ConPTY. Ein Terminal braucht eine Festbreitenschrift, echte Sprechblasen gehen nicht.
- **Zotero:** entfällt vorerst, siehe Meilenstein 6.
