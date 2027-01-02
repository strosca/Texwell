// Einzige Stelle, an der die Oberfläche mit dem Windows-Teil spricht.
import { Channel, invoke } from '@tauri-apps/api/core'

export type Eintrag = { name: string; pfad: string; kinder: Eintrag[] | null }
export type Format = { crlf: boolean; bom: boolean }
export type Text = { text: string; stand: string; format: Format }
export type Gespeichert = { art: 'ok'; stand: string } | { art: 'konflikt'; geloescht: boolean }
export type Projekt = { pfad: string; name: string; beobachtet: boolean }
export type Projekttext = { pfad: string; text: string }
export type Engine = 'pdflatex' | 'xelatex' | 'lualatex'
/** `haupt` und `engine` leer: automatisch erkennen. */
export type Projekteinstellungen = { haupt: string | null; engine: Engine | null; auto: boolean; shellEscape: boolean; merken: boolean; /** Claude darf mit einer zensierten Kopie arbeiten. */ claudeKopie: boolean; /** Leer: aus babel erkennen. `aus`: nicht prüfen. */ sprache: string | null; /** Aufgeklappte Ordner im Dateibaum. */ ordner: string[] }
/** Eine einzelne Stelle, die nicht mehr gemeldet wird, mit den Wörtern links und rechts daneben. */
export type Ignoriert = { regel: string; stelle: string; davor: string; danach: string }
/** Rechtschreibung und Grammatik, für alle Projekte. */
export type Spracheinstellungen = { an: boolean; /** Auch Stilregeln. */ streng: boolean; woerterbuch: string[]; regeln: { id: string; text: string }[]; ignoriert: Ignoriert[] }
/** `thema` ist ein Name aus theme/themen.ts, leer heißt: wie Windows. */
/** `pause`: so lange nach dem letzten Tippen. `takt`: spätestens so lange nach der ersten Änderung. */
export type Autosave = { art: 'pause' | 'takt'; sekunden: number }
export type Einstellungen = { zuletzt: string[]; /** Wann zuletzt, in Millisekunden. */ geoeffnet?: Record<string, number>; thema: string | null; /** Akzentfarbe der App. */ akzent?: string | null; /** Größe der Oberfläche in Prozent. */ zoom?: number | null; autosave?: Autosave | null; /** Knopf „Formatieren“ in der Statusleiste. Fehlt es, ist er an. */ formatierHinweis?: boolean | null; claudeFenster?: { breite: number; tiefe: number | null } | null; /** Projekte, deren PDF schon einmal ein eigenes Fenster hatte. */ pdfFenster?: Record<string, { offen: boolean }>; /** Pfad des mitgelieferten Projekts „Erste Schritte“. */ anleitung?: string | null; sprache?: Spracheinstellungen; layouts: Record<string, unknown>; projekte: Record<string, Projekteinstellungen> }
export type Vorlage = { name: string; beschreibung: string; eigene: boolean; /** Aus Angaben entstanden, lässt sich also anpassen. */ angaben: boolean }
/** Was die Startseite über ein Projekt zeigt. Zeiten in Millisekunden. */
export type Ueberblick = { geaendert: number | null; dateien: number; groesse: number; texte: Projekttext[] }
/** Dateien, die unverändert aus einem Projekt (ganzer Pfad) oder einem gespeicherten Layout (Name) mitkommen. */
export type Beilagen = { projekt?: string; layout?: string; /** Neuer Pfad zu bisherigem. */ dateien: Record<string, string> }
export type Layoutdateien = { angaben: unknown; texte: Projekttext[]; /** Was nicht unter `texte` steht. */ andere: string[] }
export type Auftrag = { haupt: string; engine: Engine; shellEscape: boolean; neu: boolean; merken: boolean }
export type Resultat = { art: 'gut' | 'fehler' | 'abgebrochen'; log: string; literatur: string; hinweis: string | null; pdfTrotzdem: boolean; dauerMs: number }
/** Kasten in Punkten ab der oberen linken Ecke der Seite. */
export type Stelle = { seite: number; x: number; y: number; breite: number; hoehe: number }

/** Links, oben, rechts, unten als Anteil der Seite. */
export type Rahmen = [number, number, number, number]

export type Aenderung = { pfad: string; art: 'neu' | 'geaendert' | 'weg' }
/** Ein Stand des ganzen Projekts. Zwei Stände mit demselben Vorgänger sind zwei Äste. */
export type Stand = { id: number; eltern: number | null; zeit: number; name: string | null; anlass: string | null; aenderungen: Aenderung[] }
/** `kopf`: der Stand, auf dem das Projekt gerade aufbaut. `jetzt`: was sich seitdem geändert hat. */
export type Uebersicht = { kopf: number | null; staende: Stand[]; jetzt: Aenderung[]; ausgelassen: Record<string, string> }
export type Zurueck = { weg: string[]; geblieben: string[] }

/** Was Claude von einem Projekt nicht sieht. `begriffe`: ohne \private markiert. `dateien`: alles außer Text, `frei` davon ist freigegeben. */
export type Privat = { begriffe: string[]; abgelehnt: string[]; frei: string[]; dateien: { pfad: string; art: 'bild' | 'pdf' | 'andere'; groesse: number }[] }
/** Nutzer und Claude haben dieselbe Datei geändert. `meins` leer: gelöscht. */
export type Konflikt = { pfad: string; basis: string; meins: string | null; claudes: string; stand: string | null; format: Format }

export type GitAenderung = { pfad: string; art: 'neu' | 'geaendert' | 'weg' | 'konflikt' }
export type GitUebersicht = {
  /** Ist Git installiert, und gehört das Projekt zu einem Repository? */
  git: boolean; repository: boolean
  /** Ordner des Repositorys, wenn das Projekt nur ein Teil davon ist. */
  groesser: string | null
  zweig: string | null; adresse: string | null
  /** Commits, die noch nicht auf GitHub liegen. */
  voraus: number
  /** Mitten in einem Pull mit Konflikten. */
  zusammenfuehren: boolean
  person: boolean
  aenderungen: GitAenderung[]
  /** Neueste zuerst. `oben`: liegt auf GitHub, `hier`: ist schon in diesem Projekt. */
  commits: { id: string; eltern: string[]; titel: string; zeit: number; oben: boolean; hier: boolean }[]
  /** `neu`: anders als das eingecheckte. `fremd`: Dort liegt etwas, das in keinem Commit steckt. */
  pdf: { pfad: string; neu: boolean; fremd: boolean } | null
}

export const rust = {
  historie: (projekt: string) => invoke<Uebersicht>('historie_lesen', { projekt }),
  /** Ohne `zwang` nur, wenn sich genug geändert hat. Nennt den Stand, auf dem das Projekt jetzt aufbaut. */
  historieSichern: (projekt: string, zwang: boolean, name: string | null, anlass: string | null) => invoke<number | null>('historie_sichern', { projekt, zwang, name, anlass }),
  historieBenennen: (projekt: string, id: number, name: string | null) => invoke<void>('historie_benennen', { projekt, id, name }),
  /** Was sich von diesem Stand bis zu einem anderen geändert hat, ohne `bis` bis jetzt. */
  historieVergleich: (projekt: string, id: number, bis: number | null = null) => invoke<Aenderung[]>('historie_vergleich', { projekt, id, bis }),
  historieRoh: async (projekt: string, id: number, pfad: string) => new Uint8Array(await invoke<ArrayBuffer>('historie_roh', { projekt, id, pfad })),
  historieZurueck: (projekt: string, id: number) => invoke<Zurueck>('historie_zurueck', { projekt, id }),
  historieDateienZurueck: (projekt: string, id: number, pfade: string[], anlass: string) => invoke<Zurueck>('historie_dateien_zurueck', { projekt, id, pfade, anlass }),
  projektOeffnen: (pfad: string) => invoke<Projekt>('projekt_oeffnen', { pfad }),
  projektSchliessen: () => invoke<void>('projekt_schliessen'),
  baum: (projekt: string) => invoke<Eintrag[]>('baum_lesen', { projekt }),
  lesen: (projekt: string, pfad: string) => invoke<Text>('datei_lesen', { projekt, pfad }),
  dateiRoh: async (projekt: string, pfad: string) => new Uint8Array(await invoke<ArrayBuffer>('datei_roh', { projekt, pfad })),
  stand: (projekt: string, pfad: string) => invoke<string | null>('datei_stand', { projekt, pfad }),
  schreiben: (projekt: string, pfad: string, text: string, format: Format, erwartet: string | null) =>
    invoke<Gespeichert>('datei_schreiben', { projekt, pfad, text, format, erwartet }),
  dateiAnlegen: (projekt: string, pfad: string) => invoke<void>('datei_anlegen', { projekt, pfad }),
  /** Nennt den Namen der Kopie. */
  duplizieren: (projekt: string, pfad: string) => invoke<string>('datei_duplizieren', { projekt, pfad }),
  ordnerAnlegen: (projekt: string, pfad: string) => invoke<void>('ordner_anlegen', { projekt, pfad }),
  umbenennen: (projekt: string, von: string, nach: string) => invoke<void>('umbenennen', { projekt, von, nach }),
  papierkorb: (projekt: string, pfad: string) => invoke<void>('in_papierkorb', { projekt, pfad }),
  entwurfSichern: (projekt: string, pfad: string, text: string) => invoke<void>('entwurf_sichern', { projekt, pfad, text }),
  entwurfLesen: (projekt: string, pfad: string) => invoke<string | null>('entwurf_lesen', { projekt, pfad }),
  entwurfLoeschen: (projekt: string, pfad: string) => invoke<void>('entwurf_loeschen', { projekt, pfad }),
  einstellungen: () => invoke<Einstellungen>('einstellungen_lesen'),
  projektMerken: (pfad: string) => invoke<Einstellungen>('projekt_merken', { pfad }),
  projektVergessen: (pfad: string) => invoke<Einstellungen>('projekt_vergessen', { pfad }),
  layoutMerken: (pfad: string, layout: unknown) => invoke<void>('layout_merken', { pfad, layout }),
  projektEinstellen: (pfad: string, werte: Projekteinstellungen) => invoke<void>('projekt_einstellen', { pfad, werte }),
  texte: (projekt: string) => invoke<Projekttext[]>('texte_lesen', { projekt }),
  fingerabdruck: (projekt: string) => invoke<string>('fingerabdruck_lesen', { projekt }),
  texOrt: () => invoke<string | null>('tex_ort'),
  texEinrichten: () => invoke<void>('tex_einrichten'),
  kompilieren: (projekt: string, auftrag: Auftrag) => invoke<Resultat>('kompilieren', { projekt, auftrag }),
  kompilierenAbbrechen: () => invoke<void>('kompilieren_abbrechen'),
  /** Leer, wenn es noch kein PDF gibt. */
  pdf: async (projekt: string, haupt: string) => new Uint8Array(await invoke<ArrayBuffer>('pdf_lesen', { projekt, haupt })),
  pdfUebernehmen: (projekt: string, haupt: string) => invoke<void>('pdf_uebernehmen', { projekt, haupt }),
  pdfExportieren: (projekt: string, haupt: string, ziel: string) => invoke<void>('pdf_exportieren', { projekt, haupt, ziel }),
  zumPdf: (projekt: string, haupt: string, pfad: string, zeile: number, titel = false) => invoke<Stelle | null>('zum_pdf', { projekt, haupt, pfad, zeile, titel }),
  zumText: (projekt: string, haupt: string, seite: number, x: number, y: number) =>
    invoke<{ pfad: string; zeile: number } | null>('zum_text', { projekt, haupt, seite, x, y }),
  /** Eine PDF-Seite als SVG. */
  pdfZerlegen: (projekt: string, pfad: string, seite: number, rahmen?: Rahmen) => invoke<string>('pdf_zerlegen', { projekt, pfad, seite, rahmen: rahmen ?? null }),
  /**
   * Größe in pt, `erwartet` wie bei `schreiben`. `pfad` darf auch ein Ort außerhalb des Projekts sein.
   * Mit `ersatz` tritt die Zeichnung an die Stelle einer Seite, der Rest von `quelle` bleibt.
   */
  zeichnungAlsPdf: (projekt: string, pfad: string, svg: string, breite: number, hoehe: number, erwartet: string | null, ersatz?: { quelle: string; seite: number }) =>
    invoke<Gespeichert>('zeichnung_als_pdf', { projekt, pfad, svg, breite, hoehe, quelle: ersatz?.quelle ?? '', seite: ersatz?.seite ?? null, erwartet }),
  /** Lässt Seiten weg und schneidet andere zu. Seiten zählen ab 1. */
  pdfBeschneiden: (projekt: string, quelle: string, pfad: string, weg: number[], rahmen: Record<string, Rahmen>, erwartet: string | null) =>
    invoke<Gespeichert>('pdf_beschneiden', { projekt, quelle, pfad, weg, rahmen, erwartet }),
  bildSchreiben: (projekt: string, pfad: string, inhalt: Uint8Array, erwartet: string | null) => {
    const kopf = Object.entries({ projekt, pfad, erwartet }).filter(([, w]) => w !== null).map(([n, w]) => [n, encodeURIComponent(w!)])
    return invoke<Gespeichert>('bild_schreiben', inhalt, { headers: Object.fromEntries(kopf) })
  },
  spracheDa: () => invoke<boolean>('sprache_da'),
  spracheEinrichten: () => invoke<void>('sprache_einrichten'),
  /** Startet LTeX+ und nennt die Nummer des Laufs. */
  spracheStarten: (beiNachricht: (n: string) => void) => {
    const ausgabe = new Channel<string>()
    ausgabe.onmessage = beiNachricht
    return invoke<number>('sprache_starten', { ausgabe })
  },
  spracheSenden: (nr: number, zeile: string) => invoke<void>('sprache_senden', { nr, zeile }),
  spracheBeenden: (nr: number) => invoke<void>('sprache_beenden', { nr }),
  /** Welche Wörter das Wörterbuch von Windows nicht kennt. `null`, wenn es die Sprache nicht hat. */
  spracheUnbekannt: (sprache: string, woerter: string[]) => invoke<string[] | null>('sprache_unbekannt', { sprache, woerter }),
  spracheMerken: (werte: Spracheinstellungen) => invoke<void>('sprache_merken', { werte }),
  themaMerken: (thema: string | null) => invoke<void>('thema_merken', { thema }),
  /** Ist es schon offen, kommt es nur nach vorn. */
  pdfFensterOeffnen: (projekt: string, name: string) => invoke<void>('pdf_fenster_oeffnen', { projekt, name }),
  /** `andocken`: Beim nächsten Mal liegt das PDF wieder in Texwell. */
  pdfFensterSchliessen: (projekt: string, andocken: boolean) => invoke<void>('pdf_fenster_schliessen', { projekt, andocken }),
  pdfFensterMerken: () => invoke<void>('pdf_fenster_merken'),
  pdfFensterZeigen: () => invoke<void>('pdf_fenster_zeigen'),
  claudeFensterMerken: (groesse: { breite: number; tiefe: number | null }) => invoke<void>('claude_fenster_merken', { groesse }),
  formatierHinweisMerken: (an: boolean) => invoke<void>('formatier_hinweis_merken', { an }),
  akzentMerken: (akzent: string | null) => invoke<void>('akzent_merken', { akzent }),
  autosaveMerken: (werte: Autosave) => invoke<void>('autosave_merken', { werte }),
  neuesFenster: () => invoke<void>('neues_fenster'),
  zoomMerken: (zoom: number) => invoke<void>('zoom_merken', { zoom }),
  arbeitsordner: () => invoke<string>('arbeitsordner_lesen'),
  arbeitsordnerMerken: (pfad: string) => invoke<void>('arbeitsordner_merken', { pfad }),
  vorlagen: () => invoke<Vorlage[]>('vorlagen_lesen'),
  vorlageSpeichern: (projekt: string, name: string) => invoke<void>('vorlage_speichern', { projekt, name }),
  vorlageImportieren: (quelle: string, name: string) => invoke<void>('vorlage_importieren', { quelle, name }),
  vorlageLoeschen: (name: string) => invoke<void>('vorlage_loeschen', { name }),
  projektAnlegen: (arbeitsordner: string, name: string, vorlage: string, eigene: boolean) => invoke<string>('projekt_anlegen', { arbeitsordner, name, vorlage, eigene }),
  projektImportieren: (arbeitsordner: string, name: string, quelle: string) => invoke<string>('projekt_importieren', { arbeitsordner, name, quelle }),
  /** Ist Pandoc schon da? Sonst lädt es `wordImportieren`. */
  wordBereit: () => invoke<boolean>('word_bereit'),
  wordImportieren: (arbeitsordner: string, name: string, quelle: string) => invoke<{ pfad: string; hinweise: string[] }>('word_importieren', { arbeitsordner, name, quelle }),
  wordAbbrechen: () => invoke<void>('word_abbrechen'),
  projektExportieren: (projekt: string, ziel: string) => invoke<void>('projekt_exportieren', { projekt, ziel }),
  /** `vorlage`: zuerst deren Dateien, darüber `dateien`. */
  layoutVorschau: (dateien: Record<string, string>, vorlage: string | null, beilagen: Beilagen | null, haupt: string, engine: Engine) => invoke<Resultat>('layout_vorschau', { dateien, vorlage, beilagen, auftrag: { haupt, engine, shellEscape: false, neu: false, merken: false } }),
  layoutPdf: async (haupt: string) => new Uint8Array(await invoke<ArrayBuffer>('layout_pdf', { haupt })),
  layoutLesen: (name: string) => invoke<Layoutdateien>('layout_lesen', { name }),
  /** Liest irgendein Projekt, ohne es zu öffnen. */
  layoutQuelle: (pfad: string) => invoke<Layoutdateien>('layout_quelle_lesen', { pfad }),
  /** `alt`: das Layout, das dadurch ersetzt wird. */
  layoutSpeichern: (name: string, alt: string | null, dateien: Record<string, string>, angaben: unknown, beilagen: Beilagen | null = null) => invoke<void>('layout_speichern', { name, alt, dateien, angaben, beilagen }),
  /** Antwort von Claude, leer nach dem Abbrechen. */
  layoutEntwerfen: (anleitung: string, wunsch: string) => invoke<string>('layout_entwerfen', { anleitung, wunsch }),
  layoutEntwerfenAbbrechen: () => invoke<void>('layout_entwerfen_abbrechen'),
  projektnamePruefen: (arbeitsordner: string, name: string) => invoke<void>('projektname_pruefen', { arbeitsordner, name }),
  projektAusDateien: (arbeitsordner: string, name: string, dateien: Record<string, string>) => invoke<string>('projekt_aus_dateien', { arbeitsordner, name, dateien }),
  ueberblick: (pfad: string) => invoke<Ueberblick>('ueberblick_lesen', { pfad }),
  ueberblickPdf: async (pfad: string, haupt: string) => new Uint8Array(await invoke<ArrayBuffer>('ueberblick_pdf', { pfad, haupt })),
  gitLesen: (projekt: string, haupt: string | null) => invoke<GitUebersicht>('git_lesen', { projekt, haupt }),
  gitEinrichten: (projekt: string, haupt: string | null) => invoke<void>('git_einrichten', { projekt, haupt }),
  gitVerbinden: (projekt: string, adresse: string) => invoke<void>('git_verbinden', { projekt, adresse }),
  gitPerson: (projekt: string, name: string, mail: string) => invoke<void>('git_person', { projekt, name, mail }),
  /** Mit `haupt` kommt das fertige PDF mit. */
  gitCommit: (projekt: string, nachricht: string, pfade: string[], haupt: string | null, pdfErsetzen: boolean) => invoke<void>('git_commit', { projekt, nachricht, pfade, haupt, pdfErsetzen }),
  gitPush: (projekt: string) => invoke<void>('git_push', { projekt }),
  gitPull: (projekt: string) => invoke<'gleich' | 'neu' | 'konflikt'>('git_pull', { projekt }),
  gitZuruecknehmen: (projekt: string) => invoke<void>('git_zuruecknehmen', { projekt }),
  /** Letzter Commit oder eine Seite eines Konflikts. Leer, wenn es die Datei dort nicht gibt. */
  gitFassung: async (projekt: string, pfad: string, welche: 'basis' | 'meine' | 'andere') => new Uint8Array(await invoke<ArrayBuffer>('git_fassung', { projekt, pfad, welche })),
  gitLoesen: (projekt: string, pfad: string, wahl: 'text' | 'meine' | 'andere') => invoke<void>('git_loesen', { projekt, pfad, wahl }),
  gitImBrowser: (projekt: string, neu: boolean) => invoke<void>('git_im_browser', { projekt, neu }),
  /** `fortsetzen`: Nummer einer früheren Unterhaltung. */
  claudeChatStarten: (projekt: string, fortsetzen: string | null, beiZeile: (zeile: string) => void) => {
    const ausgabe = new Channel<string>()
    ausgabe.onmessage = beiZeile
    return invoke<void>('claude_chat_starten', { projekt, fortsetzen, ausgabe })
  },
  claudeChatSenden: (zeile: string) => invoke<void>('claude_chat_senden', { zeile }),
  claudeChatBeenden: () => invoke<void>('claude_chat_beenden'),
  /** Öffnet die Anmeldung in einem eigenen Fenster und wartet, bis es zu ist. */
  claudeAnmelden: () => invoke<void>('claude_anmelden'),
  privatAnsehen: (projekt: string) => invoke<Privat>('privat_ansehen', { projekt }),
  privatMerken: (projekt: string, begriffe: string[], abgelehnt: string[], frei: string[]) => invoke<void>('privat_merken', { projekt, begriffe, abgelehnt, frei }),
  /** Bringt die Kopie auf den Stand des Projekts. `true`, wenn sich etwas geändert hat. */
  privatStellen: (projekt: string) => invoke<boolean>('privat_stellen', { projekt }),
  /** Überträgt Claudes Änderungen. `abgelehnt`: Dateien, die Claude nicht ändern darf. */
  privatHolen: (projekt: string) => invoke<{ geschrieben: string[]; konflikte: Konflikt[]; abgelehnt: string[] }>('privat_holen', { projekt }),
  privatSetzen: (projekt: string, haupt: string, engine: Engine) => invoke<void>('privat_setzen', { projekt, haupt, engine }),
  privatLoeschen: (projekt: string) => invoke<void>('privat_loeschen', { projekt }),
}
