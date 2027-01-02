// Steuert das Kompilieren: wann, womit, und was die Oberfläche darüber weiß.
import { listen } from '@tauri-apps/api/event'
import { create } from 'zustand'
import { rust, type Engine, type Projekteinstellungen, type Resultat } from '../../gemeinsam/rust'
import { completionStatus } from '@codemirror/autocomplete'
import { allesSichern, dokument, tasten, useDokumente } from '../editor/dokumente'
import { engineRaten, hauptdateiRaten } from '../projekt/index'
import { projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'
import { definitionSichern } from '../privat/privat'
import { texte, texteVeraltet } from '../projekt/texte'
import { auswerten, type Problem } from './log'
import { halbfertig, pause } from './pausen'

type Zustand = {
  /** `undefined`, solange noch gesucht wird. */
  tex: string | null | undefined
  einrichten: boolean
  laeuft: boolean
  /** Fortschritt in Worten, vom Windows-Teil. */
  schritt: string
  /** Geschätzt, 0 bis 1. `null`: läuft, Umfang noch unbekannt. */
  anteil: number | null
  haupt: string | null
  engine: Engine
  resultat: Resultat | null
  probleme: Problem[]
  /** Warum es gar nicht erst losging. */
  fehler: string
  /** Zählt hoch, sobald ein neues PDF bereitliegt. */
  pdfNr: number
  problemeOffen: boolean
  /** Es gibt Änderungen, die noch nicht im PDF sind. Der Text sagt, worauf Texwell wartet. */
  wartet: string
  /** Text oder Dateien sind anders als beim letzten Lauf, gespeichert oder nicht. */
  veraltet: boolean
}
const LEER = { laeuft: false, haupt: null, engine: 'pdflatex' as Engine, resultat: null, probleme: [], fehler: '', pdfNr: 0, wartet: '', veraltet: false }
export const useKompilieren = create<Zustand>(() => ({ tex: undefined, einrichten: false, schritt: '', anteil: null, problemeOffen: false, ...LEER }))
const { getState: jetzt, setState: setzen } = useKompilieren

let lauf = 0
let letzterStand = ''
/** Zu diesem Stand gehört das Ergebnis, das gerade zu sehen ist. */
let fertigerStand = ''
const projektPfad = () => useProjekt.getState().projekt?.pfad

/** Gespeichertes zählt über den Fingerabdruck, Getipptes sofort. Zeichnungen speichert der Nutzer, vorher ändern sie am PDF nichts. */
const ungespeichert = () => Object.values(useDokumente.getState().offen).some((o) => !o.manuell && o.zustand !== 'sauber')
function veraltetSetzen(stand: string) {
  const veraltet = stand !== fertigerStand || ungespeichert()
  if (veraltet !== jetzt().veraltet) setzen({ veraltet })
}

/** Welche Datei und Engine gelten: Wahl des Nutzers, sonst erkannt. */
export async function zielBestimmen(): Promise<{ haupt: string | null; engine: Engine; erkannt: string | null }> {
  const e = projekteinstellungen()
  const alle = await texte()
  const erkannt = hauptdateiRaten(alle)
  const haupt = e.haupt && alle.some((t) => t.pfad === e.haupt) ? e.haupt : erkannt
  const engine = e.engine ?? engineRaten(alle.find((t) => t.pfad === haupt)?.text ?? '')
  return { haupt, engine, erkannt }
}

export async function kompilieren({ neu = false, vonHand = true } = {}) {
  const projekt = projektPfad()
  if (!projekt || !jetzt().tex || jetzt().einrichten) return
  const nr = ++lauf
  nichtsFaellig()
  automatisch = !vonHand
  erstesDa = false
  bekanntMerken()
  const gilt = () => nr === lauf && projektPfad() === projekt
  setzen({ laeuft: true, schritt: 'Kompiliert', anteil: null, fehler: '' })
  try {
    // Automatisch läuft es ohnehin nach dem Speichern. Hier noch mal zu speichern
    // würde beim Tippen immer neue Läufe auslösen.
    if (vonHand) {
      await allesSichern()
      texteVeraltet()
    }
    const [{ haupt, engine }, stand] = await Promise.all([zielBestimmen(), rust.fingerabdruck(projekt)])
    if (!gilt()) return
    letzterStand = stand
    // Dieselbe Änderung wurde inzwischen noch einmal gemeldet.
    if (faelligerStand === stand) nichtsFaellig()
    if (!haupt) return setzen({ laeuft: false, haupt, fehler: 'Texwell findet keine Datei mit \\documentclass und \\begin{document}.' })
    setzen({ haupt, engine })
    // Was jetzt kompiliert wird. Bis zum Ergebnis kann der Text schon anders sein.
    const quellen = await texte()
    const r = await rust.kompilieren(projekt, { haupt, engine, shellEscape: projekteinstellungen().shellEscape, neu, merken: projekteinstellungen().merken })
    if (!gilt()) return
    if (r.art === 'abgebrochen') return setzen({ laeuft: false })
    const probleme = auswerten(r.log, r.literatur, projekt, haupt, quellen, r.art === 'gut')
    const erstes = r.pdfTrotzdem && !(await rust.pdf(projekt, haupt)).length
    // Noch nie ein gutes PDF: Dann ist eines mit Fehlern besser als keines.
    if (erstes) await rust.pdfUebernehmen(projekt, haupt)
    if (!gilt()) return
    // Sind alle Fehler behoben, klappt die Liste von selbst zu.
    const behoben = r.art === 'gut' && !probleme.length
    fertigerStand = stand
    setzen((s) => ({ laeuft: false, resultat: r, probleme, problemeOffen: s.problemeOffen && !(behoben && s.probleme.length > 0), pdfNr: r.art === 'gut' || erstes ? s.pdfNr + 1 : s.pdfNr }))
    // Während des Laufs kann weitergeschrieben worden sein.
    veraltetSetzen(await rust.fingerabdruck(projekt).catch(() => stand))
  } catch (e) {
    if (gilt()) setzen({ laeuft: false, fehler: String(e) })
  }
}

/** Wartet, bis das PDF zu den Dateien passt. `false`, wenn es dabei Fehler gab und das letzte gute bleibt. */
export async function pdfAktuell(): Promise<boolean> {
  const projekt = projektPfad()
  if (!projekt || !jetzt().tex) return true
  const stand = await rust.fingerabdruck(projekt)
  if (stand !== letzterStand || (!jetzt().laeuft && !jetzt().resultat)) void kompilieren()
  if (jetzt().laeuft) await new Promise<void>((ok) => { const ab = useKompilieren.subscribe((s) => { if (!s.laeuft) { ab(); ok() } }) })
  return jetzt().resultat?.art === 'gut' && !jetzt().fehler
}

export function abbrechen() {
  lauf++
  nichtsFaellig()
  setzen({ laeuft: false })
  void rust.kompilierenAbbrechen()
}

export async function trotzdemZeigen() {
  const projekt = projektPfad(), { haupt } = jetzt()
  if (!projekt || !haupt) return
  await rust.pdfUebernehmen(projekt, haupt)
  setzen((s) => ({ pdfNr: s.pdfNr + 1 }))
}

// Automatisch kompiliert wird nicht sofort, sondern wenn es passt.
let faellig = false, faelligerStand = ''
let uhr: ReturnType<typeof setTimeout> | undefined
/** Letzter Tastendruck im Text und letzte Änderung überhaupt. */
let getippt = 0, geaendert = 0
/** Der laufende Lauf kam nicht vom Nutzer. Hat er sein erstes PDF schon gezeigt? */
let automatisch = false, erstesDa = false
/** Was beim letzten Lauf schon offen war, hält den nächsten nicht mehr auf. */
const bekannt = new Map<string, string>()

function nichtsFaellig() {
  faellig = false
  clearTimeout(uhr)
  if (jetzt().wartet) setzen({ wartet: '' })
}
function offenes(): string {
  const { aktiv } = useDokumente.getState(), d = dokument(aktiv)
  if (!d || !/\.(tex|ltx)$/i.test(aktiv)) return ''
  return halbfertig(d.text, d.view.state.selection.main.head)
}
function bekanntMerken() {
  const { aktiv } = useDokumente.getState()
  if (aktiv) bekannt.set(aktiv, offenes())
}

/** Startet den fälligen Lauf oder stellt die Uhr auf den nächsten passenden Moment. */
function planen() {
  clearTimeout(uhr)
  if (!faellig || !projekteinstellungen().auto) return nichtsFaellig()
  // Ein begonnener Lauf darf sein PDF noch zeigen. Sonst käme beim Schreiben nie eines zustande.
  if (jetzt().laeuft && automatisch && !erstesDa) return setzen({ wartet: 'Kompiliert gleich noch mal' })
  const { aktiv } = useDokumente.getState(), view = dokument(aktiv)?.view
  const schreibt = !!view?.hasFocus && document.hasFocus()
  const offen = schreibt ? offenes() : ''
  const unfertig = schreibt && (completionStatus(view.state) === 'active' || (!!offen && offen !== bekannt.get(aktiv)))
  const rest = Math.max(getippt, geaendert) + pause(jetzt().resultat?.dauerMs ?? 0, { schreibt, offen: unfertig }) - Date.now()
  if (rest <= 0) return void kompilieren({ vonHand: false })
  setzen({ wartet: unfertig ? `Wartet noch. ${offen}`.trim() : 'Kompiliert in der nächsten Schreibpause' })
  uhr = setTimeout(planen, rest)
}

/** Nach jeder Änderung im Projekt. Kompiliert nur, wenn sich wirklich etwas geändert hat. */
export async function projektGeaendert() {
  texteVeraltet()
  const projekt = projektPfad()
  if (!projekt || !jetzt().tex) return
  const stand = await rust.fingerabdruck(projekt).catch(() => letzterStand)
  if (projektPfad() !== projekt) return
  veraltetSetzen(stand)
  if (stand === letzterStand || !projekteinstellungen().auto) return
  // Kam die Änderung nicht vom Nutzer, sondern etwa von Claude, zählt die Ruhe ab jetzt.
  // Eigenes Speichern kommt erst lange nach dem letzten Buchstaben, da war schon Ruhe.
  if (Date.now() - Math.max(getippt, +(useDokumente.getState().gespeichertUm ?? 0)) > 2500) geaendert = Date.now()
  faellig = true
  faelligerStand = stand
  planen()
}

/** Ändert die Einstellungen des offenen Projekts und kompiliert damit neu. */
export async function projektEinstellen(werte: Partial<Projekteinstellungen>) {
  await projekteinstellungenMerken(werte)
  if (projekteinstellungen().auto) void kompilieren()
}

export async function einrichten() {
  setzen({ einrichten: true, anteil: null, schritt: 'Einrichtung beginnt', fehler: '' })
  try {
    await rust.texEinrichten()
    setzen({ tex: await rust.texOrt(), einrichten: false })
    void kompilieren()
  } catch (e) {
    setzen({ einrichten: false, fehler: String(e) })
  }
}

async function projektGeoeffnet() {
  lauf++
  letzterStand = fertigerStand = ''
  nichtsFaellig()
  bekannt.clear()
  setzen(LEER)
  texteVeraltet()
  const projekt = projektPfad()
  if (!projekt) return
  // Vor dem ersten Lauf, sonst folgte gleich ein zweiter. Lässt sich nicht schreiben, geht alles andere trotzdem.
  await definitionSichern().catch(() => {})
  const { haupt, engine } = await zielBestimmen()
  if (projektPfad() !== projekt || jetzt().haupt) return
  setzen((s) => ({ haupt, engine, pdfNr: s.pdfNr + 1 }))
  if (projekteinstellungen().auto) void kompilieren({ vonHand: false })
}

let begonnen = false
/** Einmal beim Start der App. */
export function kompilierenStarten() {
  if (begonnen) return
  begonnen = true
  void listen<string>('kompilieren-stand', (e) => setzen({ schritt: e.payload }))
  void listen<number | null>('kompilieren-anteil', (e) => setzen({ anteil: e.payload }))
  // Der erste Durchgang ist zu sehen, während LaTeX noch Verweise nachzieht.
  void listen<string>('pdf-zwischenstand', (e) => {
    if (e.payload !== projektPfad() || !jetzt().laeuft) return
    erstesDa = true
    setzen((s) => ({ pdfNr: s.pdfNr + 1 }))
    planen()
  })
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt === vorher.projekt) return
    if (vorher.projekt) void rust.kompilierenAbbrechen()
    void projektGeoeffnet().catch((e) => setzen({ fehler: String(e) }))
  })
  // Auf Netzlaufwerken meldet Windows nichts, deshalb auch nach eigenem Speichern nachsehen.
  useDokumente.subscribe((s, vorher) => {
    const neu = s.offen[s.aktiv]
    if (neu?.zustand !== 'offen' || neu === vorher.offen[s.aktiv]) return
    getippt = Date.now()
    if (!neu.manuell && !jetzt().veraltet) setzen({ veraltet: true })
    if (faellig) planen()
  })
  // Strg+S speichert und kompiliert, immer. Auch wenn automatisches Kompilieren aus ist.
  tasten.gespeichert = () => void kompilieren()
  // Wer den Text verlässt, will wohl das PDF ansehen.
  const verlassen = () => setTimeout(() => faellig && planen())
  document.addEventListener('focusout', verlassen)
  window.addEventListener('blur', verlassen)
  useKompilieren.subscribe((s, vorher) => !s.laeuft && vorher.laeuft && faellig && planen())
  useDokumente.subscribe((s, vorher) => s.gespeichertUm !== vorher.gespeichertUm && s.gespeichertUm && void projektGeaendert())
  void rust.texOrt().then((tex) => {
    setzen({ tex })
    if (tex && useProjekt.getState().projekt && !jetzt().resultat && projekteinstellungen().auto) void kompilieren({ vonHand: false })
  })
}
