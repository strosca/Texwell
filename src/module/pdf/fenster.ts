// Das PDF in einem eigenen Fenster. Dort läuft eine zweite, kleine Oberfläche. Was sie wissen muss, schickt ihr das
// Hauptfenster als Spiegel. Was sie selbst nicht kann, etwa im Text springen, schickt sie als Wunsch zurück.
import { emitTo, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { create } from 'zustand'
import { pdfPlatz, useAbgedockt } from '../../app/anordnung'
import { zoomen } from '../../app/zoom'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Projekt, type Stelle } from '../../gemeinsam/rust'
import { springen } from '../editor/springen'
import { einrichten, kompilieren, useKompilieren } from '../kompilieren/kompilieren'
import { useProjekt } from '../projekt/projekt'
import type { Ansicht, Ort } from './ansicht'

/** Läuft diese Oberfläche im Fenster, in dem nur das PDF liegt? */
export const imFenster = new URLSearchParams(location.search).has('pdf')

export type Blattstand = { seite: number; seiten: number; prozent: number }
export const useStand = create<Blattstand>(() => ({ seite: 0, seiten: 0, prozent: 100 }))

/** Die Ansicht dieses Fensters. Wird sie beim An- oder Abdocken neu aufgebaut, geht es am selben Ort weiter. */
export const blatt: { ansicht: Ansicht | null; ort: Ort | null } = { ansicht: null, ort: null }

type Lauf = Pick<ReturnType<typeof useKompilieren.getState>, 'tex' | 'einrichten' | 'laeuft' | 'schritt' | 'fehler' | 'haupt' | 'pdfNr'>
export type Spiegel = { projekt: Projekt; thema: string | null; zoom: number; lauf: Lauf; ort: Ort | null }
type Wunsch =
  | { art: 'bereit' | 'cursor' | 'andocken' | 'kompilieren' | 'einrichten' }
  | { art: 'zoom'; richtung: number }
  | { art: 'springen'; pfad: string; zeile: number }
  | { art: 'stand'; stand: Blattstand; ort: Ort | null }
/** Vom PDF-Fenster an das Hauptfenster. */
export const wuenschen = (w: Wunsch) => void emitTo('main', 'pdf-wunsch', w).catch(melden)

const projektPfad = () => useProjekt.getState().projekt?.pfad

function spiegel(): Spiegel | null {
  const { projekt, einstellungen: e } = useProjekt.getState()
  const { tex, einrichten, laeuft, schritt, fehler, haupt, pdfNr } = useKompilieren.getState()
  return projekt && { projekt, thema: e.thema, zoom: e.zoom ?? 100, lauf: { tex, einrichten, laeuft, schritt, fehler, haupt, pdfNr }, ort: blatt.ansicht?.ort() ?? blatt.ort }
}
let geschickt = ''
function spiegeln(immer = false) {
  if (!useAbgedockt.getState().pdf && !immer) return
  const s = spiegel()
  if (!s) return
  // Wo der Nutzer liest, weiß das PDF-Fenster selbst am besten. Das löst also nichts aus.
  const neu = JSON.stringify({ ...s, ort: null })
  if (neu === geschickt && !immer) return
  geschickt = neu
  void emitTo('pdf', 'pdf-spiegel', s).catch(melden)
}

export const markieren = (stelle: Stelle) => {
  if (useAbgedockt.getState().pdf) void emitTo('pdf', 'pdf-markieren', stelle).catch(melden)
  else blatt.ansicht?.markieren(stelle)
}

export async function abdocken() {
  const projekt = useProjekt.getState().projekt
  if (!projekt) return
  await rust.pdfFensterOeffnen(projekt.pfad, projekt.name)
  if (projektPfad() !== projekt.pfad) return
  // Versteckt lässt sich nichts mehr ausmessen.
  blatt.ort = blatt.ansicht?.ort() ?? blatt.ort
  pdfPlatz(true)
  spiegeln()
}

export function andocken() {
  const projekt = projektPfad()
  if (!useAbgedockt.getState().pdf || !projekt) return
  pdfPlatz(false)
  void rust.pdfFensterSchliessen(projekt, true).catch(melden)
}

function erfuellen(w: Wunsch, cursor: () => void) {
  switch (w.art) {
    case 'bereit': return spiegeln(true)
    case 'cursor': return cursor()
    case 'andocken': return andocken()
    case 'kompilieren': return void kompilieren()
    case 'einrichten': return void einrichten()
    case 'zoom': return zoomen(w.richtung)
    case 'stand':
      blatt.ort = w.ort
      return useStand.setState(w.stand)
    case 'springen': {
      // Wer im PDF auf eine Stelle klickt, will dort weiterschreiben.
      const f = getCurrentWindow()
      return void springen(w.pfad, w.zeile).then(() => f.unminimize()).then(() => f.setFocus()).catch(melden)
    }
  }
}

let begonnen = false
/** Einmal beim Start der App, im Hauptfenster. */
export function pdfFensterStarten(cursor: () => void) {
  if (begonnen) return
  begonnen = true
  void listen<Wunsch>('pdf-wunsch', (e) => { if (useAbgedockt.getState().pdf || e.payload.art === 'bereit') erfuellen(e.payload, cursor) })
  void listen<string>('pdf-fenster-zu', (e) => { if (e.payload === projektPfad()) andocken() })
  useKompilieren.subscribe(() => spiegeln())
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt === vorher.projekt) return spiegeln()
    blatt.ort = null
    const offen = !!s.projekt && !!s.einstellungen.pdfFenster?.[s.projekt.pfad]?.offen
    // Vor dem ersten Zeichnen, damit das PDF nicht erst kurz in Texwell aufblitzt.
    useAbgedockt.setState({ pdf: offen })
    if (offen) void abdocken().catch((e) => { melden(e); andocken() })
    else if (vorher.projekt) void rust.pdfFensterSchliessen(vorher.projekt.pfad, false).catch(melden)
  })
}
