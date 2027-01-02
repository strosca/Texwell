import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { FrageDialog } from '../gemeinsam/Frage'
import { Hinweis } from '../gemeinsam/Hinweis'
import { melden } from '../gemeinsam/meldung'
import { allesAbgleichen, allesSichern, tasten } from '../module/editor/dokumente'
import { kompilieren, kompilierenStarten, projektGeaendert } from '../module/kompilieren/kompilieren'
import { cursorImPdf } from '../module/pdf/PdfReiter'
import { pdfFensterStarten } from '../module/pdf/fenster'
import { etwasGeaendert, historieStarten } from '../module/historie/historie'
import { formatieren } from '../module/formatieren/formatieren'
import { gitStarten } from '../module/git/git'
import { Funde } from '../module/sprache/Funde'
import { spracheStarten } from '../module/sprache/sprache'
import { rust } from '../gemeinsam/rust'
import { zoomen, zoomStarten } from './zoom'
import { Probleme } from '../module/kompilieren/Probleme'
import { sucheZeigen } from '../module/suche/Suche'
import { Statusleiste } from './Statusleiste'
import { Durchsicht } from '../module/privat/Durchsicht'
import { ClaudeEbene } from '../module/claude/ClaudeEbene'
import { claudeStarten, zeigen } from '../module/claude/chat'
import { baumLaden, einstellungenAuffrischen, starten, useProjekt } from '../module/projekt/projekt'
import { Slots } from './Slots'
import { Kopfleiste } from './Kopfleiste'
import { Startseite } from './Startseite'
import { Fensterleiste } from './Fensterleiste'

const abgleichen = () => {
  if (!useProjekt.getState().projekt) return
  void baumLaden().catch(() => {})
  void allesAbgleichen()
  void projektGeaendert()
}
const zurueckImFenster = () => {
  void einstellungenAuffrischen().catch(() => {})
  abgleichen()
}
tasten.kompilieren = () => void kompilieren()
tasten.imPdf = (leise) => void cursorImPdf(leise).catch(melden)

const letzterStand = async () => {
  const pfad = useProjekt.getState().projekt?.pfad
  if (pfad) await rust.historieSichern(pfad, false, null, null)
}

/** Vor allen anderen, damit es auch im Editor gilt. */
const zoomtaste = (e: KeyboardEvent) => {
  const richtung = { '+': 1, '=': 1, '-': -1, '0': 0 }[e.key]
  if (!e.ctrlKey || e.altKey || richtung === undefined || (e.shiftKey && e.key === '=')) return
  e.preventDefault()
  e.stopPropagation()
  zoomen(richtung)
}

const taste = (e: KeyboardEvent) => {
  if (!e.ctrlKey || !useProjekt.getState().projekt) return
  // Strg+Alt ist auf deutschen Tastaturen dasselbe wie AltGr, daher zählt die Taste statt des Zeichens.
  if (e.altKey) {
    if (e.code !== 'KeyF' || e.shiftKey || document.querySelector('dialog[open]')) return
    e.preventDefault()
    return formatieren()
  }
  if (e.shiftKey && e.key.toLowerCase() === 'f') sucheZeigen()
  else if (!e.shiftKey && e.key.toLowerCase() === 'k') zeigen()
  // Im Text und beim Zeichnen ist Strg+S schon erledigt. Überall sonst speichert und kompiliert es genauso.
  else if ((e.key === 'Enter' || (!e.shiftKey && e.key.toLowerCase() === 's')) && !e.defaultPrevented) void kompilieren()
  else return
  e.preventDefault()
}

/** Eine danebengezogene Datei würde das Fenster sonst wie im Browser zu dieser Datei schicken. */
const keineDatei = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }

export function App() {
  const { bereit, projekt } = useProjekt()
  useEffect(() => {
    kompilierenStarten()
    pdfFensterStarten()
    claudeStarten()
    historieStarten()
    gitStarten()
    spracheStarten()
    void starten().then(zoomStarten)
    addEventListener('keydown', zoomtaste, true)
    const fenster = getCurrentWindow()
    const abmelden = [
      listen<string>('projekt-geaendert', (e) => {
        if (e.payload !== useProjekt.getState().projekt?.pfad) return
        etwasGeaendert()
        abgleichen()
      }),
      fenster.onCloseRequested(async (e) => {
        e.preventDefault()
        // Auch wenn das Speichern hängt, soll sich das Fenster schließen lassen.
        await Promise.race([allesSichern().then(letzterStand), new Promise((ok) => setTimeout(ok, 5000))]).catch(() => {})
        const projekt = useProjekt.getState().projekt?.pfad
        if (projekt) await rust.pdfFensterSchliessen(projekt, false).catch(() => {})
        await fenster.destroy()
      }),
    ]
    addEventListener('focus', zurueckImFenster)
    addEventListener('keydown', taste)
    addEventListener('dragover', keineDatei)
    addEventListener('drop', keineDatei)
    return () => {
      removeEventListener('keydown', zoomtaste, true)
      removeEventListener('keydown', taste)
      removeEventListener('dragover', keineDatei)
      removeEventListener('drop', keineDatei)
      removeEventListener('focus', zurueckImFenster)
      abmelden.forEach((a) => void a.then((f) => f()))
    }
  }, [])
  return (
    <div className="app">
      {projekt && <Kopfleiste />}
      {projekt ? <Slots key={projekt.pfad} /> : bereit ? <Startseite /> : <Fensterleiste />}
      {projekt && <Probleme />}
      {projekt && <Funde />}
      {projekt && <Statusleiste />}
      {projekt && <ClaudeEbene key={`claude ${projekt.pfad}`} />}
      <Hinweis />
      {projekt && <Durchsicht />}
      <FrageDialog />
    </div>
  )
}
