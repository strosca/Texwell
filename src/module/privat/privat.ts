// Privatmodus: Claude arbeitet in einer zensierten Kopie. Hier steht, wann sie entsteht, wann Claudes Änderungen
// zurückkommen und was der Nutzer vorher durchsieht. Zensiert und gesperrt wird im Windows-Teil (src-tauri/src/privat).
import type { EditorView } from '@codemirror/view'
import { create } from 'zustand'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Konflikt, type Privat } from '../../gemeinsam/rust'
import { allesAbgleichen, allesSichern, dokument } from '../editor/dokumente'
import { sichern } from '../historie/historie'
import { useKompilieren, zielBestimmen } from '../kompilieren/kompilieren'
import { argument, option } from '../layout/latex'
import { baumLaden, useProjekt } from '../projekt/projekt'
import { texte, texteVeraltet } from '../projekt/texte'
import { finden, marken, unentschieden, type Fund } from './finden'
import { verschmelzen } from './verschmelzen'

export type Anlass = 'zugriff' | 'neu' | 'ansehen'
type Durchsicht = { anlass: Anlass; projekt: string; name: string; privat: Privat; /** Schon mit \private markiert. */ markiert: string[]; funde: Fund[]; /** Noch nie gezeigt. */ neue: string[]; dann: () => Promise<unknown> | void }
export const usePrivat = create<{ durchsicht: Durchsicht | null }>(() => ({ durchsicht: null }))

const projektPfad = () => useProjekt.getState().projekt?.pfad

async function lage() {
  const { projekt } = useProjekt.getState()
  if (!projekt) throw 'Es ist kein Projekt geöffnet.'
  // Ein Name kann eben erst von außen dazugekommen sein.
  texteVeraltet()
  const [privat, alle] = await Promise.all([rust.privatAnsehen(projekt.pfad), texte()])
  const markiert = [...new Set(alle.flatMap((t) => marken(t.text).map((m) => m.text)))]
  const funde = unentschieden(finden(alle), markiert, [])
  const neue = unentschieden(funde, privat.begriffe, privat.abgelehnt).map((f) => f.wert)
  return { projekt: projekt.pfad, name: projekt.name, privat, markiert, funde, neue }
}

/** Zeigt, was Claude nicht zu sehen bekommt. `dann` läuft nach dem Bestätigen. */
export async function durchsehen(anlass: Anlass, dann: Durchsicht['dann'] = () => {}) {
  const l = await lage()
  if (l.projekt === projektPfad()) usePrivat.setState({ durchsicht: { anlass, ...l, dann } })
}

let prueft = false
/** Vor jeder Nachricht: Ist ein Name dazugekommen, über den der Nutzer noch nicht entschieden hat? */
export async function vorherPruefen(dann: () => void) {
  if (prueft || usePrivat.getState().durchsicht) return
  prueft = true
  try {
    const l = await lage()
    if (l.projekt !== projektPfad()) return
    if (l.neue.length) usePrivat.setState({ durchsicht: { anlass: 'neu', ...l, dann } })
    else dann()
  } finally {
    prueft = false
  }
}

/** Bringt die Kopie auf den Stand des Projekts. Vorher kommt herüber, was Claude noch geändert hat. */
export async function stellen() {
  const projekt = projektPfad()
  if (!projekt) return
  await holen()
  if (await rust.privatStellen(projekt)) setzenBald()
}

let kette: Promise<unknown> = Promise.resolve()
/** Überträgt Claudes Änderungen ins Projekt. Nennt Dateien, bei denen das nicht erlaubt ist. */
export function holen(): Promise<string[]> {
  const dran = kette.then(uebertragen, uebertragen)
  kette = dran
  return dran
}
async function uebertragen(): Promise<string[]> {
  const projekt = projektPfad()
  if (!projekt) return []
  await allesSichern()
  const { geschrieben, konflikte, abgelehnt } = await rust.privatHolen(projekt)
  const gescheitert = [...abgelehnt]
  for (const k of konflikte) {
    try { await loesen(projekt, k) } catch (e) { melden(`„${k.pfad}“: ${e}`); gescheitert.push(k.pfad) }
  }
  if (geschrieben.length || konflikte.length) {
    texteVeraltet()
    await Promise.all([baumLaden(), allesAbgleichen()])
  }
  return gescheitert
}

async function schreiben(projekt: string, k: Konflikt, text: string) {
  const g = await rust.schreiben(projekt, k.pfad, text, k.format, k.stand)
  return g.art === 'ok'
}

/** Nutzer und Claude haben dieselbe Datei geändert. An verschiedenen Stellen passt beides zusammen, sonst fragt Texwell. */
async function loesen(projekt: string, k: Konflikt) {
  const beides = k.meins === null ? null : verschmelzen(k.basis, k.meins, k.claudes)
  if (beides !== null && (await schreiben(projekt, k, beides))) return
  const name = k.pfad.split('/').pop()
  await new Promise<void>((fertig) => fragen({
    titel: k.meins === null ? `„${name}“ wieder anlegen?` : `Du und Claude habt dieselbe Stelle geändert`,
    text: k.meins === null ? `Claude hat „${k.pfad}“ geändert, aber die Datei gibt es nicht mehr.` : `In „${k.pfad}“ passen deine und Claudes Änderung nicht zusammen. Was du sonst in der Datei geändert hast, bleibt. Deine Fassung steht danach noch in der Historie.`,
    ja: k.meins === null ? 'Wieder anlegen' : 'Claudes Fassung nehmen',
    sonst: k.meins === null ? undefined : { text: 'Meine behalten', tun: async () => {} },
    tun: async () => {
      if (k.meins === null) {
        await rust.dateiAnlegen(projekt, k.pfad)
        k = { ...k, stand: await rust.stand(projekt, k.pfad) }
      } else {
        await sichern({ zwang: true, anlass: `Vor Claudes Fassung von ${name}` })
        // Inzwischen kann der Nutzer weitergeschrieben haben.
        const jetzt = await rust.lesen(projekt, k.pfad)
        k = { ...k, meins: jetzt.text, stand: jetzt.stand, format: jetzt.format }
      }
      if (!(await schreiben(projekt, k, k.meins === null ? k.claudes : verschmelzen(k.basis, k.meins, k.claudes, true)!))) throw 'Die Datei hat sich gerade geändert. Versuche es noch einmal.'
    },
    danach: fertig,
  }))
}

let wartet = false
/** Setzt das Dokument für Claude neu, aber erst nach dem PDF des Nutzers. */
export function setzenBald() {
  if (wartet) return
  wartet = true
  const projekt = projektPfad()
  void (async () => {
    // Das Speichern eben löst meist noch einen Lauf für den Nutzer aus.
    await new Promise((ok) => setTimeout(ok, 5000))
    if (useKompilieren.getState().laeuft) await new Promise<void>((ok) => { const ab = useKompilieren.subscribe((s) => { if (!s.laeuft) { ab(); ok() } }) })
    wartet = false
    if (!projekt || projekt !== projektPfad() || !useKompilieren.getState().tex) return
    const { haupt, engine } = await zielBestimmen()
    if (haupt) await rust.privatSetzen(projekt, haupt, engine)
  })().catch(() => { wartet = false })
}

const DEFINIERT = /\\(?:(?:provide|(?:re)?new)command|DeclareRobustCommand)\*?\s*\{?\s*\\private\b|\\def\s*\\private\b/
/** LaTeX kennt `\private` nicht von selbst. Fehlt die Zeile, kommt sie in die Hauptdatei. */
export async function definitionSichern() {
  const projekt = projektPfad(), alle = await texte()
  if (!projekt || alle.some((t) => DEFINIERT.test(t.text))) return
  const { haupt } = await zielBestimmen(), text = alle.find((t) => t.pfad === haupt)?.text
  const klasse = text && /\\documentclass\b/.exec(text)
  if (!haupt || !text || !klasse) return melden('Damit LaTeX \\private kennt, braucht die Hauptdatei diese Zeile: \\providecommand{\\private}[1]{#1}')
  const nach = klasse.index + klasse[0].length, ende = argument(text, option(text, nach)?.bis ?? nach)?.bis
  if (!ende) return
  const zeilenende = text.indexOf('\n', ende), ab = zeilenende < 0 || text.slice(ende, zeilenende).trim().replace(/^%.*/, '') ? ende : zeilenende
  const insert = '\n\\providecommand{\\private}[1]{#1} % verbirgt den Inhalt vor Claude'
  const d = dokument(haupt)
  if (d) d.view.dispatch({ changes: { from: ab, insert } })
  else {
    const t = await rust.lesen(projekt, haupt)
    if (t.text === text) await rust.schreiben(projekt, haupt, text.slice(0, ab) + insert + text.slice(ab), t.format, t.stand)
    texteVeraltet()
  }
  melden(`„${haupt}“ hat dafür eine Zeile bekommen, damit LaTeX \\private kennt. Im PDF ändert sich nichts.`)
}

/** Setzt `\private{…}` um die Auswahl. */
export function alsPrivat(view: EditorView) {
  const { from, to } = view.state.selection.main
  const text = view.state.sliceDoc(from, to), links = text.length - text.trimStart().length, rein = text.trim()
  if (!rein) return
  const tiefe = [...rein.replace(/\\./g, '')].reduce((n, c) => (n < 0 ? n : n + (c === '{' ? 1 : c === '}' ? -1 : 0)), 0)
  if (tiefe || /\n\s*\n/.test(rein)) return melden('Markiere nur den Namen oder die Nummer, ohne einzelne Klammern und Absätze.')
  const von = from + links
  view.dispatch({ changes: [{ from: von, insert: '\\private{' }, { from: von + rein.length, insert: '}' }], selection: { anchor: von + rein.length + 10 } })
  view.focus()
  void definitionSichern().catch(melden)
}
