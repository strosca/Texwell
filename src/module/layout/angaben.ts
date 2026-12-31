// Was sich an einem Layout einstellen lässt. Diese Liste bestimmt das Formular, was Claude ausfüllen
// darf und was als gültig zählt. Umgesetzt werden die Angaben in erzeugen.ts.
export type Wert = string | number | boolean
/** Nur was ausgefüllt ist. Alles andere bleibt, wie LaTeX es vorgibt. */
export type Angaben = Record<string, Wert>
export type Feld = { id: string; name: string; hilfe?: string } & (
  | { art: 'zahl'; einheit: string; min: number; max: number; beispiel: string }
  | { art: 'wahl'; optionen: Record<string, string> }
  | { art: 'schalter' }
  | { art: 'farbe' }
  | { art: 'text'; beispiel?: string; vorschlaege?: string[]; lang?: boolean }
)
export type Gruppe = { name: string; felder: Feld[] }

const zahl = (id: string, name: string, einheit: string, min: number, max: number, beispiel: string, hilfe?: string): Feld => ({ id, name, art: 'zahl', einheit, min, max, beispiel, hilfe })
const wahl = (id: string, name: string, optionen: Record<string, string>, hilfe?: string): Feld => ({ id, name, art: 'wahl', optionen, hilfe })
const schalter = (id: string, name: string, hilfe?: string): Feld => ({ id, name, art: 'schalter', hilfe })
const text = (id: string, name: string, beispiel?: string): Feld => ({ id, name, art: 'text', beispiel })

export const PLATZHALTER = ['{Seite}', 'Seite {Seite} von {Seiten}', '{Kapitel}', '{Abschnitt}', '{Titel}', '{Autor}', '{Datum}']
const leiste = (id: string, name: string): Feld => ({ id, name, art: 'text', vorschlaege: PLATZHALTER, beispiel: 'leer' })

export const GRUPPEN: Gruppe[] = [
  { name: 'Dokument', felder: [
    wahl('art', 'Art', { artikel: 'Aufsatz, Abgabe', bericht: 'Abschlussarbeit', buch: 'Buch' }, 'Abschlussarbeit und Buch haben Kapitel. Die liegen in eigenen Dateien.'),
    wahl('sprache', 'Sprache', { deutsch: 'Deutsch', englisch: 'Englisch' }),
    wahl('papier', 'Papier', { a4: 'A4', a5: 'A5', letter: 'US Letter' }),
    schalter('quer', 'Querformat'),
    schalter('zweiseitig', 'Doppelseitig bedruckt', 'Innen und außen wechseln dann von Seite zu Seite.'),
    schalter('zweispaltig', 'Zweispaltig'),
  ] },
  { name: 'Seitenränder', felder: [
    zahl('randOben', 'Oben', 'cm', 0, 12, '2,5'),
    zahl('randUnten', 'Unten', 'cm', 0, 12, '2,5'),
    zahl('randLinks', 'Links (innen)', 'cm', 0, 12, '3'),
    zahl('randRechts', 'Rechts (außen)', 'cm', 0, 12, '2,5'),
    zahl('bindung', 'Zugabe für die Bindung', 'mm', 0, 40, '5'),
    zahl('kopfAbstand', 'Kopfzeile bis Text', 'cm', 0, 5, '0,8'),
    zahl('fussAbstand', 'Text bis Fußzeile', 'cm', 0, 5, '1'),
  ] },
  { name: 'Text', felder: [
    wahl('schrift', 'Schrift', { latinmodern: 'Latin Modern (typisch LaTeX)', times: 'Times', palatino: 'Palatino', charter: 'Charter', libertinus: 'Libertinus', garamond: 'Garamond', arial: 'Helvetica (wie Arial)', sourcesans: 'Source Sans', fira: 'Fira Sans' }),
    zahl('groesse', 'Textgröße', 'pt', 6, 24, '12'),
    zahl('zeilenabstand', 'Zeilenabstand', 'fach', 0.8, 3, '1,5', '1,5 entspricht \\onehalfspacing.'),
    wahl('ausrichtung', 'Ausrichtung', { block: 'Blocksatz', links: 'Linksbündig' }),
    zahl('einzug', 'Einzug neuer Absätze', 'cm', 0, 5, '0,5'),
    zahl('absatzAbstand', 'Abstand zwischen Absätzen', 'pt', 0, 60, '6'),
    schalter('ohneTrennung', 'Wörter nicht trennen'),
    { id: 'textfarbe', name: 'Textfarbe', art: 'farbe' },
  ] },
  { name: 'Überschriften', felder: [
    wahl('ueberSchrift', 'Schrift', { text: 'Wie der Text', serifenlos: 'Serifenlos' }),
    wahl('ueberSchnitt', 'Schnitt', { fett: 'Fett', normal: 'Normal', kapitaelchen: 'Kapitälchen' }),
    wahl('ueberAusrichtung', 'Ausrichtung', { links: 'Links', mitte: 'Zentriert' }),
    { id: 'ueberFarbe', name: 'Farbe', art: 'farbe' },
    wahl('nummernTiefe', 'Nummeriert', { 0: 'Gar nicht', 1: 'Nur die oberste Ebene (1)', 2: 'Bis zur zweiten (1.1)', 3: 'Bis zur dritten (1.1.1)', 4: 'Bis zur vierten (1.1.1.1)' }),
    zahl('groesseKapitel', 'Kapitel', 'pt', 6, 60, '20'),
    zahl('groesseAbschnitt', 'Abschnitt', 'pt', 6, 60, '16'),
    zahl('groesseUnter', 'Unterabschnitt', 'pt', 6, 60, '14'),
    zahl('groesseUnterUnter', 'Dritte Unterebene', 'pt', 6, 60, '12'),
    zahl('vorKapitel', 'Abstand vor Kapiteln', 'pt', 0, 200, '0'),
    zahl('nachKapitel', 'Abstand nach Kapiteln', 'pt', 0, 200, '24'),
    zahl('vorAbschnitt', 'Abstand vor Abschnitten', 'pt', 0, 100, '18'),
    zahl('nachAbschnitt', 'Abstand nach Abschnitten', 'pt', 0, 100, '8'),
    zahl('vorUnter', 'Abstand vor Unterabschnitten', 'pt', 0, 100, '14'),
    zahl('nachUnter', 'Abstand nach Unterabschnitten', 'pt', 0, 100, '6'),
  ] },
  { name: 'Kopf- und Fußzeile', felder: [
    leiste('kopfLinks', 'Kopf links (innen)'), leiste('kopfMitte', 'Kopf Mitte'), leiste('kopfRechts', 'Kopf rechts (außen)'),
    leiste('fussLinks', 'Fuß links (innen)'), leiste('fussMitte', 'Fuß Mitte'), leiste('fussRechts', 'Fuß rechts (außen)'),
    schalter('kopfLinie', 'Linie unter dem Kopf'), schalter('fussLinie', 'Linie über dem Fuß'),
    zahl('kopfGroesse', 'Schriftgröße darin', 'pt', 5, 20, '9'),
  ] },
  { name: 'Titel', felder: [
    wahl('titelArt', 'Titel', { keiner: 'Keiner', oben: 'Oben auf der ersten Seite', seite: 'Eigene Titelseite' }),
    text('titel', 'Titel', 'Titel der Arbeit'), text('untertitel', 'Untertitel'), text('autor', 'Name', 'Vorname Nachname'),
    text('arbeitsart', 'Art der Arbeit', 'Bachelorarbeit'), text('hochschule', 'Hochschule', 'Universität Musterstadt'), text('fachbereich', 'Fachbereich'),
    text('matrikel', 'Matrikelnummer'), text('betreuer', 'Betreuung'), { ...text('datum', 'Datum', 'heute') },
  ] },
  { name: 'Verzeichnisse', felder: [
    schalter('inhalt', 'Inhaltsverzeichnis'),
    wahl('inhaltTiefe', 'Zeigt', { 1: 'Nur die oberste Ebene', 2: 'Zwei Ebenen', 3: 'Drei Ebenen', 4: 'Vier Ebenen' }),
    schalter('abbildungen', 'Abbildungsverzeichnis'), schalter('tabellen', 'Tabellenverzeichnis'),
    schalter('roemisch', 'Seiten davor römisch zählen'),
  ] },
  { name: 'Bilder, Listen, Fußnoten', felder: [
    zahl('bildtextGroesse', 'Text unter Bildern', 'pt', 5, 24, '10'),
    schalter('bildtextFett', '„Abbildung 1“ fett'), schalter('bildtextKurz', '„Abb.“ statt „Abbildung“'),
    schalter('listenEng', 'Listen ohne Abstand zwischen den Punkten'),
    zahl('fussnotenGroesse', 'Fußnoten', 'pt', 5, 20, '9'),
    schalter('fussnotenDurch', 'Fußnoten durchgehend zählen', 'Sonst beginnen sie in jedem Kapitel neu.'),
  ] },
  { name: 'Literatur und Pakete', felder: [
    wahl('literatur', 'Literatur', { keine: 'Keine', autorjahr: 'Autor und Jahr', nummern: 'Nummern [1]', kuerzel: 'Kürzel [Mus20]', apa: 'APA', ieee: 'IEEE', fussnoten: 'In Fußnoten' }),
    { id: 'linkFarbe', name: 'Farbe von Verweisen', art: 'farbe' },
    schalter('mathe', 'Mathe', 'amsmath, amssymb, mathtools'), schalter('einheiten', 'Einheiten', 'siunitx, mit Dezimalkomma auf Deutsch'),
    schalter('schoeneTabellen', 'Tabellen', 'booktabs, tabularx'), schalter('code', 'Programmcode', 'listings, mit Rahmen und Zeilennummern'),
    { id: 'zusatz', name: 'Eigene Zeilen für den Vorspann', art: 'text', lang: true, hilfe: 'Für alles, was oben fehlt. Kommt unverändert ans Ende der Einstellungen.' },
  ] },
]
export const FELDER = GRUPPEN.flatMap((g) => g.felder)

export const alsZahl = (t: string): number | null => (/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(t) ? Number(t.replace(',', '.')) : null)

/** Behält nur, was es gibt und was in den Grenzen liegt. Auch für Antworten von Claude und alte Dateien. */
export function pruefen(roh: unknown): Angaben {
  const aus: Angaben = {}
  if (typeof roh !== 'object' || !roh) return aus
  for (const f of FELDER) {
    const w = (roh as Record<string, unknown>)[f.id]
    if (w === undefined || w === null || w === '') continue
    if (f.art === 'zahl') {
      const n = typeof w === 'number' ? w : alsZahl(String(w))
      if (n !== null && Number.isFinite(n) && n >= f.min && n <= f.max) aus[f.id] = n
    } else if (f.art === 'schalter') { if (w === true) aus[f.id] = true } else if (f.art === 'wahl') { if (Object.hasOwn(f.optionen, String(w))) aus[f.id] = String(w) } else if (f.art === 'farbe') { if (/^#[0-9a-f]{6}$/i.test(String(w))) aus[f.id] = String(w).toLowerCase() } else if (typeof w === 'string') aus[f.id] = f.lang ? w : w.replace(/\s+/g, ' ')
  }
  return aus
}

/** Beschreibt die Felder für Claude, eine Zeile je Feld. */
export const alsAnleitung = () => GRUPPEN.map((g) => `${g.name}:\n${g.felder.map((f) => {
  const was = f.art === 'zahl' ? `Zahl in ${f.einheit}, ${f.min} bis ${f.max}` : f.art === 'schalter' ? 'true oder weglassen' : f.art === 'farbe' ? 'Farbe wie #1a5fb4' : f.art === 'wahl' ? `eins von ${Object.entries(f.optionen).map(([k, v]) => `"${k}" (${v})`).join(', ')}` : f.vorschlaege ? `Text, Platzhalter ${f.vorschlaege.filter((v) => /^\{\w+\}$/.test(v)).join(' ')} {Seiten}` : 'Text'
  return `- ${f.id}: ${f.name}. ${was}${f.hilfe ? `. ${f.hilfe}` : ''}`
}).join('\n')}`).join('\n\n')
