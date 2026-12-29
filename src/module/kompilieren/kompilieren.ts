// Steuert das Kompilieren: wann, womit, und was die Oberfläche darüber weiß.
import { listen } from '@tauri-apps/api/event'
import { create } from 'zustand'
import { rust, type Engine, type Projekteinstellungen, type Resultat } from '../../gemeinsam/rust'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { engineRaten, hauptdateiRaten } from '../projekt/index'
import { projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'
import { texte, texteVeraltet } from '../projekt/texte'
import { auswerten, type Problem } from './log'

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
}
const LEER = { laeuft: false, haupt: null, engine: 'pdflatex' as Engine, resultat: null, probleme: [], fehler: '', pdfNr: 0 }
export const useKompilieren = create<Zustand>(() => ({ tex: undefined, einrichten: false, schritt: '', anteil: null, problemeOffen: false, ...LEER }))
const { getState: jetzt, setState: setzen } = useKompilieren

let lauf = 0
let letzterStand = ''
const projektPfad = () => useProjekt.getState().projekt?.pfad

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
    if (!haupt) return setzen({ laeuft: false, haupt, fehler: 'Texwell findet keine Datei mit \\documentclass und \\begin{document}.' })
    setzen({ haupt, engine })
    const r = await rust.kompilieren(projekt, { haupt, engine, shellEscape: projekteinstellungen().shellEscape, neu, merken: projekteinstellungen().merken })
    if (!gilt()) return
    if (r.art === 'abgebrochen') return setzen({ laeuft: false })
    const probleme = auswerten(r.log, r.literatur, projekt, haupt)
    const erstes = r.pdfTrotzdem && !(await rust.pdf(projekt, haupt)).length
    // Noch nie ein gutes PDF: Dann ist eines mit Fehlern besser als keines.
    if (erstes) await rust.pdfUebernehmen(projekt, haupt)
    if (!gilt()) return
    // Sind alle Fehler behoben, klappt die Liste von selbst zu.
    const behoben = r.art === 'gut' && !probleme.length
    setzen((s) => ({ laeuft: false, resultat: r, probleme, problemeOffen: s.problemeOffen && !(behoben && s.probleme.length > 0), pdfNr: r.art === 'gut' || erstes ? s.pdfNr + 1 : s.pdfNr }))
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
  setzen({ laeuft: false })
  void rust.kompilierenAbbrechen()
}

export async function trotzdemZeigen() {
  const projekt = projektPfad(), { haupt } = jetzt()
  if (!projekt || !haupt) return
  await rust.pdfUebernehmen(projekt, haupt)
  setzen((s) => ({ pdfNr: s.pdfNr + 1 }))
}

/** Nach jeder Änderung im Projekt. Kompiliert nur, wenn sich wirklich etwas geändert hat. */
export async function projektGeaendert() {
  texteVeraltet()
  const projekt = projektPfad()
  if (!projekt || !jetzt().tex || !projekteinstellungen().auto) return
  const stand = await rust.fingerabdruck(projekt).catch(() => letzterStand)
  if (stand === letzterStand || projektPfad() !== projekt) return
  letzterStand = stand
  void kompilieren({ vonHand: false })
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
  letzterStand = ''
  setzen(LEER)
  texteVeraltet()
  const projekt = projektPfad()
  if (!projekt) return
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
  void listen<string>('pdf-zwischenstand', (e) => e.payload === projektPfad() && jetzt().laeuft && setzen((s) => ({ pdfNr: s.pdfNr + 1 })))
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt === vorher.projekt) return
    if (vorher.projekt) void rust.kompilierenAbbrechen()
    void projektGeoeffnet().catch((e) => setzen({ fehler: String(e) }))
  })
  // Auf Netzlaufwerken meldet Windows nichts, deshalb auch nach eigenem Speichern nachsehen.
  useDokumente.subscribe((s, vorher) => s.gespeichertUm !== vorher.gespeichertUm && s.gespeichertUm && void projektGeaendert())
  void rust.texOrt().then((tex) => {
    setzen({ tex })
    if (tex && useProjekt.getState().projekt && !jetzt().resultat && projekteinstellungen().auto) void kompilieren({ vonHand: false })
  })
}
