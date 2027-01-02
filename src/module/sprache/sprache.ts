// Steuert Rechtschreibung und Grammatik: wann geprüft wird und was die Oberfläche darüber weiß.
// Lebt außerhalb von React. Geprüft werden nur offene Dateien, eine nach der anderen.
import { listen } from '@tauri-apps/api/event'
import type { Text } from '@codemirror/state'
import { create } from 'zustand'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Spracheinstellungen } from '../../gemeinsam/rust'
import { dokument, dokumente, useDokumente, type Dokument } from '../editor/dokumente'
import { hauptdateiRaten } from '../projekt/index'
import { projekteinstellungen, useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { Ltex, type Bereich, type Diagnose } from './ltex'
import { gleicheStelle, imWoerterbuch, istRechtschreibung, LATEX, spracheErkennen, stimmt, umfeld, vorbereiten, wortteile, zuPruefen, type Sprachwahl } from './text'
import { eigeneFunde } from './regeln'
import { inOrdnung, zitierteNamen } from './zweitmeinung'
import { fundBei, fundeIn, fundeSetzen, type Fund } from './unterstreichen'

const PAUSE = 500

type Zustand = {
  /** Ob LTeX+ eingerichtet ist. `undefined`, solange noch nachgesehen wird. */
  da: boolean | undefined
  einrichten: boolean
  schritt: string
  anteil: number | null
  prueft: boolean
  fehler: string
  /** Erkannt oder eingestellt, für das offene Projekt. */
  sprache: Sprachwahl | null
  /** Nach Pfad, nur geprüfte Dateien. */
  funde: Record<string, Eintrag[]>
  listeOffen: boolean
}
export type Eintrag = Fund & { zeile: number; stelle: string }
export const useSprache = create<Zustand>(() => ({ da: undefined, einrichten: false, schritt: '', anteil: null, prueft: false, fehler: '', sprache: null, funde: {}, listeOffen: false }))
const { getState: jetzt, setState: setzen } = useSprache

const VORGABE: Spracheinstellungen = { an: true, streng: false, woerterbuch: [], regeln: [], ignoriert: [] }
export const spracheinstellungen = (): Spracheinstellungen => ({ ...VORGABE, ...useProjekt.getState().einstellungen.sprache })

/** Womit ein Dokument zuletzt geprüft wurde. */
type Stand = { uri: string; doc: Text | null; sprache: Sprachwahl; streng: boolean }
const staende = new Map<Dokument, Stand>()
let ltex: Ltex | null = null
/** Zählt hoch, wenn alles bisher Laufende nicht mehr gilt. */
let runde = 0
let dateinummer = 0
let laeuft: Promise<void> | null = null
let uhr: ReturnType<typeof setTimeout> | undefined
let abgestuerzt = 0

const eingeschaltet = () => !!useProjekt.getState().projekt && spracheinstellungen().an && projekteinstellungen().sprache !== 'aus'

/** Sprache und Schärfe für die Prüfung, die gerade läuft. */
let auftrag: { sprache: Sprachwahl; streng: boolean } = { sprache: 'de-DE', streng: false }
const fuerLtex = () => ({
  enabled: ['latex'], language: auftrag.sprache, checkFrequency: 'edit', completionEnabled: false, clearDiagnosticsWhenClosingFile: true,
  additionalRules: { enablePickyRules: auftrag.streng }, latex: LATEX, 'ltex-ls': { logLevel: 'severe' },
})

export async function spracheErkannt(): Promise<Sprachwahl> {
  const alle = await texte(), e = projekteinstellungen()
  const haupt = alle.find((t) => t.pfad === (e.haupt ?? hauptdateiRaten(alle)))?.text ?? ''
  // Ohne babel zählen die Wörter, und die stehen oft in den Kapiteln.
  return spracheErkennen([haupt, ...alle.filter((t) => /\.(tex|ltx)$/i.test(t.pfad) && t.text !== haupt).map((t) => t.text.replace(/\\usepackage\b|\\set(main|default)language\b/g, ''))].join('\n'))
}
const gilt = async () => (projekteinstellungen().sprache as Sprachwahl | null) ?? spracheErkannt()

function zeigen(d: Dokument, funde: Fund[]) {
  const { woerterbuch, regeln, ignoriert } = spracheinstellungen(), buch = new Set(woerterbuch), aus = new Set(regeln.map((r) => r.id))
  const doc = d.view.state.doc
  const text = ignoriert.length ? doc.toString() : ''
  const einzeln = (f: Fund) => { const hier = ignoriert.length && umfeld(text, f.von, f.bis, f.regel); return hier && ignoriert.some((i) => gleicheStelle(i, hier)) }
  const bleiben = funde.filter((f) => !aus.has(f.regel) && !(istRechtschreibung(f.regel) && imWoerterbuch(doc.sliceString(f.von, f.bis), buch)) && !einzeln(f))
  d.view.dispatch({ effects: fundeSetzen.of(bleiben) })
  const liste = bleiben.map((f) => ({ ...f, zeile: doc.lineAt(f.von).number, stelle: doc.sliceString(f.von, f.bis) })).sort((a, b) => a.von - b.von)
  setzen((s) => ({ funde: { ...s.funde, [d.pfad]: liste } }))
}

function vergessen(d: Dokument) {
  const s = staende.get(d)
  if (s?.uri) ltex?.schliessen(s.uri)
  staende.delete(d)
}

/** Nimmt weg, was zu geschlossenen oder umbenannten Dateien gehört. */
function aufraeumen() {
  const offen = new Set(dokumente())
  for (const d of staende.keys()) if (!offen.has(d)) vergessen(d)
  const funde = Object.fromEntries(Object.entries(jetzt().funde).filter(([p]) => dokument(p)))
  if (Object.keys(funde).length !== Object.keys(jetzt().funde).length) setzen({ funde })
  // Umbenannt: Der Text ist derselbe, nur der Name ist neu.
  for (const [d, s] of staende) if (s.doc && !(d.pfad in funde)) zeigen(d, fundeIn(d.view.state))
}

const stelle = (doc: Text, o: Bereich['start']) => {
  const z = doc.line(Math.min(o.line + 1, doc.lines))
  return Math.min(z.from + o.character, z.to)
}
const auswerten = (doc: Text, text: string, funde: Diagnose[], streng: boolean): Fund[] =>
  funde.map((d) => ({ von: stelle(doc, d.range.start), bis: stelle(doc, d.range.end), regel: d.code, meldung: d.message.replace(/^'[^']*': /, ''), diagnose: d }))
    .filter((f) => f.bis > f.von && stimmt(text, f.von, f.bis, f.regel, streng))

/** Texwells eigene Regeln, für Deutsch. Was LTeX+ an derselben Stelle meldet, geht vor. */
function ergaenzen(doc: Text, text: string, funde: Fund[], sprache: Sprachwahl): Fund[] {
  if (!sprache.startsWith('de')) return funde
  const ort = (pos: number) => { const z = doc.lineAt(pos); return { line: z.number - 1, character: pos - z.from } }
  return [...funde, ...eigeneFunde(text).filter((e) => !funde.some((f) => f.von < e.bis && f.bis > e.von))
    .map((e) => ({ ...e, diagnose: { range: { start: ort(e.von), end: ort(e.bis) }, code: e.regel, message: e.meldung } }))]
}

/** Nimmt weg, was das Wörterbuch von Windows kennt. Englische Wörter in einem deutschen Text hat LTeX+ als englisch gemeldet. */
async function zweitpruefen(text: string, funde: Fund[], sprache: Sprachwahl): Promise<Fund[]> {
  if (!funde.some((f) => istRechtschreibung(f.regel))) return funde
  const namen = zitierteNamen((await texte()).filter((t) => /\.bib$/i.test(t.pfad)).map((t) => t.text))
  funde = funde.filter((f) => !istRechtschreibung(f.regel) || !text.slice(f.von, f.bis).split('-').every((w) => namen.has(w)))
  const woerter = new Map<string, string[]>(), buch = new Set([...spracheinstellungen().woerterbuch, ...namen])
  const inSprache = (f: Fund) => (/_EN(_|$)/.test(f.regel) ? (sprache === 'en-GB' ? 'en-GB' : 'en-US') : sprache.startsWith('de') ? sprache : 'de-DE')
  for (const f of funde) if (istRechtschreibung(f.regel)) woerter.set(inSprache(f), [...(woerter.get(inSprache(f)) ?? []), text.slice(f.von, f.bis)])
  const gut = new Set<string>()
  // Fehlt Windows etwas, zählt eben nur LTeX+.
  for (const [s, w] of woerter) for (const wort of await inOrdnung(w, buch, (x) => rust.spracheUnbekannt(s, x).catch(() => null))) gut.add(`${s} ${wort}`)
  return funde.filter((f) => !istRechtschreibung(f.regel) || !gut.has(`${inSprache(f)} ${text.slice(f.von, f.bis)}`))
}

/** Hervorgehobenes wie `\emph{Light Source}` und Teile wie in „Low-Cost-Sensor“ sind oft Englisch. Das sieht sich LTeX+ noch einmal auf Englisch an. */
async function fremdwoerter(l: Ltex, text: string, funde: Fund[], sprache: Sprachwahl): Promise<Fund[]> {
  if (!sprache.startsWith('de')) return funde
  const frage = new Map<Fund, string[]>(), buch = new Set(spracheinstellungen().woerterbuch)
  for (const f of funde) {
    if (!istRechtschreibung(f.regel)) continue
    const wort = text.slice(f.von, f.bis), betont = /\\(emph|textit|textsl|enquote|texttt)\s*\{[^{}]*$/.test(text.slice(Math.max(0, f.von - 120), f.von))
    const w = wort.includes('-') ? wortteile(wort, buch)?.filter((t) => !teile.get(`${sprache} ${t}`)) : betont && wort.length > 3 ? [wort] : null
    if (w?.length && w.every((t) => /^[A-Za-z]{2,}$/.test(t))) frage.set(f, w)
  }
  const offen = [...new Set([...frage.values()].flat())].filter((w) => !teile.has(`en ${w}`))
  if (offen.length) {
    const vorher = auftrag, uri = `file:///texwell/${++dateinummer}.tex`
    auftrag = { sprache: 'en-US', streng: false }
    try {
      const schlecht = new Set((await l.pruefen(uri, offen.join('\n\n'))).filter((d) => istRechtschreibung(d.code)).map((d) => d.range.start.line))
      offen.forEach((w, i) => teile.set(`en ${w}`, !schlecht.has(i * 2)))
    } finally { auftrag = vorher }
    l.schliessen(uri)
  }
  return funde.filter((f) => !frage.get(f)?.every((w) => teile.get(`en ${w}`)))
}

/** Teile zusammengesetzter Wörter, nach denen LTeX+ schon gefragt wurde: Sprache und Wort, bekannt oder nicht. */
const teile = new Map<string, boolean>()
/** Verwirft Zusammengesetztes, dessen Teile alle stimmen. LTeX+ kennt „Exponent“, aber nicht „Lyapunov-Exponent“. */
async function zusammengesetzt(l: Ltex, text: string, funde: Fund[], sprache: Sprachwahl): Promise<Fund[]> {
  const buch = new Set(spracheinstellungen().woerterbuch)
  const zerlegt = new Map(funde.filter((f) => istRechtschreibung(f.regel)).map((f) => [f, wortteile(text.slice(f.von, f.bis), buch)]))
  const offen = [...new Set([...zerlegt.values()].flatMap((t) => t ?? []))].filter((t) => !teile.has(`${sprache} ${t}`))
  if (offen.length) {
    const uri = `file:///texwell/${++dateinummer}.tex`
    const schlecht = new Set((await l.pruefen(uri, offen.join('\n\n'))).filter((d) => istRechtschreibung(d.code)).map((d) => d.range.start.line))
    l.schliessen(uri)
    offen.forEach((t, i) => teile.set(`${sprache} ${t}`, !schlecht.has(i * 2)))
  }
  return funde.filter((f) => !zerlegt.get(f)?.every((t) => teile.get(`${sprache} ${t}`)))
}

const faellig = (d: Dokument, sprache: Sprachwahl, streng: boolean) => {
  const s = staende.get(d)
  return !s || s.doc !== d.view.state.doc || s.sprache !== sprache || s.streng !== streng
}

/** Prüft, bis nichts mehr offen ist. Die Datei vor dem Nutzer kommt zuerst. */
async function arbeiten() {
  const nr = runde
  const noch = () => nr === runde && eingeschaltet()
  try {
    while (noch()) {
      aufraeumen()
      const sprache = await gilt(), { streng } = spracheinstellungen(), aktiv = useDokumente.getState().aktiv
      if (!noch()) return
      setzen({ sprache })
      const offen = dokumente().filter((d) => /\.(tex|ltx)$/i.test(d.pfad) && faellig(d, sprache, streng)).sort((a, b) => Number(b.pfad === aktiv) - Number(a.pfad === aktiv))
      const d = offen[0]
      if (!d) {
        // Alles behoben: Die Liste klappt von selbst zu.
        if (jetzt().listeOffen && !Object.values(jetzt().funde).some((f) => f.length)) setzen({ listeOffen: false })
        return
      }
      const doc = d.view.state.doc, text = d.text
      if (sprache === 'aus' || !zuPruefen(d.pfad, text)) {
        vergessen(d)
        staende.set(d, { uri: '', doc, sprache, streng })
        zeigen(d, [])
        continue
      }
      setzen({ prueft: true, fehler: '' })
      if (!ltex) {
        let neu: Ltex | null = null
        neu = await Ltex.starten(fuerLtex, () => { if (neu && ltex === neu) { ltex = null; staende.clear() } })
        if (!noch()) return neu.beenden()
        ltex = neu
      }
      auftrag = { sprache, streng }
      vergessen(d)
      const uri = `file:///texwell/${++dateinummer}.tex`
      staende.set(d, { uri, doc: null, sprache, streng })
      const roh = auswerten(doc, text, await ltex.pruefen(uri, vorbereiten(text, sprache)), streng)
      const bekannt = await zusammengesetzt(ltex, text, await zweitpruefen(text, roh, sprache), sprache)
      const funde = ergaenzen(doc, text, await fremdwoerter(ltex, text, bekannt, sprache), sprache)
      if (!noch()) return
      abgestuerzt = 0
      if (d.view.state.doc !== doc) {
        // Inzwischen wurde weitergeschrieben. Erst eine Pause abwarten, dann noch mal.
        await new Promise((ok) => setTimeout(ok, PAUSE))
        continue
      }
      if (staende.get(d)?.uri !== uri) continue // inzwischen geschlossen
      staende.set(d, { uri, doc, sprache, streng })
      if (dokument(d.pfad) === d) zeigen(d, funde)
    }
  } catch (e) {
    if (!noch()) return
    // Einmal von vorn, danach nur auf Klick.
    if (abgestuerzt++ < 1) return bald(1000)
    setzen({ fehler: e === 'beendet' ? 'Die Rechtschreibprüfung wurde unerwartet beendet.' : String(e) })
  } finally {
    if (nr === runde) setzen({ prueft: false })
  }
}

function bald(pause = PAUSE) {
  clearTimeout(uhr)
  uhr = setTimeout(() => void anstossen(), pause)
}
function anstossen(): Promise<void> {
  clearTimeout(uhr)
  if (!jetzt().da || !eingeschaltet() || jetzt().fehler) return Promise.resolve()
  if (laeuft) return laeuft
  const neu = arbeiten().finally(() => { if (laeuft === neu) laeuft = null })
  return (laeuft = neu)
}

function beenden() {
  runde++
  clearTimeout(uhr)
  const alt = ltex
  ltex = null
  staende.clear()
  alt?.beenden()
  // Eine Prüfung, die noch läuft, endet jetzt von selbst.
  laeuft = null
  abgestuerzt = 0
  for (const d of dokumente()) if (fundeIn(d.view.state).length) d.view.dispatch({ effects: fundeSetzen.of([]) })
  setzen({ prueft: false, fehler: '', funde: {}, sprache: null, listeOffen: false })
}

export function nochmal() {
  abgestuerzt = 0
  setzen({ fehler: '' })
  void anstossen()
}

export async function vorschlaege(d: Dokument, f: Fund): Promise<{ von: number; bis: number; neu: string }[]> {
  const doc = d.view.state.doc
  if (f.neu !== undefined) return [{ von: f.von, bis: f.bis, neu: f.neu }]
  // Nur solange LTeX+ genau diesen Text kennt, passen die Stellen.
  if (staende.get(d)?.doc !== doc) await anstossen()
  const s = staende.get(d), frisch = fundBei(d.view.state, f.von)
  if (!ltex || s?.doc !== doc || !frisch) return []
  const liste = await ltex.vorschlaege(s.uri, frisch.diagnose)
  return liste.map((v) => ({ von: stelle(doc, v.range.start), bis: stelle(doc, v.range.end), neu: v.newText }))
}

/** Gilt für alle Projekte. */
export async function spracheEinstellen(werte: Partial<Spracheinstellungen>) {
  const neu = { ...spracheinstellungen(), ...werte }
  useProjekt.setState((s) => ({ einstellungen: { ...s.einstellungen, sprache: neu } }))
  await rust.spracheMerken(neu)
}
export const wortMerken = (wort: string) => {
  const { woerterbuch } = spracheinstellungen()
  return woerterbuch.includes(wort) ? Promise.resolve() : spracheEinstellen({ woerterbuch: [...woerterbuch, wort].sort((a, b) => a.localeCompare(b, 'de')) })
}
export const regelAbschalten = (id: string, text: string) => {
  const { regeln } = spracheinstellungen()
  return regeln.some((r) => r.id === id) ? Promise.resolve() : spracheEinstellen({ regeln: [...regeln, { id, text }] })
}

/** Nur dieser eine Fund, die Regel gilt sonst weiter. */
export const stelleIgnorieren = (text: string, f: Fund) => {
  const { ignoriert } = spracheinstellungen(), hier = umfeld(text, f.von, f.bis, f.regel)
  return ignoriert.some((i) => gleicheStelle(i, hier)) ? Promise.resolve() : spracheEinstellen({ ignoriert: [...ignoriert, hier] })
}

export function einrichtenFragen() {
  fragen({
    titel: 'Rechtschreibprüfung laden?',
    text: 'Texwell lädt dafür einmal LTeX+ von GitHub, 318 MB. Danach läuft alles ohne Internet, und kein Text verlässt deinen PC. Während der Prüfung braucht sie rund 1 GB Arbeitsspeicher.',
    ja: 'Laden',
    // Nicht warten: Der Fortschritt steht in der Statusleiste.
    tun: async () => { void einrichten() },
  })
}
async function einrichten() {
  if (jetzt().einrichten) return
  setzen({ einrichten: true, schritt: 'Rechtschreibprüfung wird geladen', anteil: null })
  try {
    await rust.spracheEinrichten()
    setzen({ da: true })
  } catch (e) {
    melden(e)
  } finally {
    setzen({ einrichten: false })
  }
  void anstossen()
}

/** Einmal beim Start der App. */
export function spracheStarten() {
  void listen<[string, number | null]>('sprache-stand', ({ payload: [schritt, anteil] }) => setzen({ schritt, anteil }))
  void rust.spracheDa().then((da) => { setzen({ da }); void anstossen() }, () => setzen({ da: false }))
  useDokumente.subscribe((s, alt) => { if (s.offen !== alt.offen || s.aktiv !== alt.aktiv) { aufraeumen(); bald() } })
  useProjekt.subscribe((s, alt) => {
    if (s.projekt?.pfad !== alt.projekt?.pfad) { beenden(); return bald() }
    if (s.einstellungen === alt.einstellungen) return
    if (!eingeschaltet()) return beenden()
    if (s.einstellungen.sprache !== alt.einstellungen.sprache) {
      // Sofort sichtbar, dann noch mal richtig: Ein gelöschtes Wort muss wieder auftauchen.
      for (const d of dokumente()) if (staende.has(d)) zeigen(d, fundeIn(d.view.state))
      for (const [d, st] of staende) staende.set(d, { ...st, doc: null })
    }
    bald()
  })
}
/** Vom Editor, bei jeder Änderung. */
export const textGeaendert = () => bald()
