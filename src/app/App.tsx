import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { FrageDialog } from '../gemeinsam/Frage'
import { melden, useMeldung } from '../gemeinsam/meldung'
import { Symbol } from '../gemeinsam/Symbol'
import { allesAbgleichen, allesSichern, tasten } from '../module/editor/dokumente'
import { kompilieren, kompilierenStarten, projektGeaendert } from '../module/kompilieren/kompilieren'
import { cursorImPdf } from '../module/pdf/PdfReiter'
import { zoomen, zoomStarten } from './zoom'
import { Probleme } from '../module/kompilieren/Probleme'
import { sucheZeigen } from '../module/suche/Suche'
import { Statusleiste } from './Statusleiste'
import { ClaudeEbene } from '../module/claude/ClaudeEbene'
import { claudeStarten, zeigen } from '../module/claude/chat'
import { baumLaden, starten, useProjekt } from '../module/projekt/projekt'
import { Slots } from './Slots'
import { Kopfleiste } from './Kopfleiste'
import { Startseite } from './Startseite'

const abgleichen = () => {
  void baumLaden().catch(() => {})
  void allesAbgleichen()
  void projektGeaendert()
}
tasten.kompilieren = () => void kompilieren()
tasten.imPdf = (leise) => void cursorImPdf(leise).catch(melden)

/** Vor allen anderen, damit es auch im Editor und im Terminal gilt. */
const zoomtaste = (e: KeyboardEvent) => {
  const richtung = { '+': 1, '=': 1, '-': -1, '0': 0 }[e.key]
  if (!e.ctrlKey || e.altKey || richtung === undefined || (e.shiftKey && e.key === '=')) return
  e.preventDefault()
  e.stopPropagation()
  zoomen(richtung)
}

const taste = (e: KeyboardEvent) => {
  if (!e.ctrlKey || !useProjekt.getState().projekt) return
  if (e.shiftKey && e.key.toLowerCase() === 'f') sucheZeigen()
  else if (!e.shiftKey && e.key.toLowerCase() === 'k') zeigen()
  else if (e.key === 'Enter' && !e.defaultPrevented) void kompilieren()
  else return
  e.preventDefault()
}

/** Eine danebengezogene Datei würde das Fenster sonst wie im Browser zu dieser Datei schicken. */
const keineDatei = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }

export function App() {
  const { bereit, projekt } = useProjekt()
  const meldung = useMeldung((s) => s.text)
  useEffect(() => {
    kompilierenStarten()
    claudeStarten()
    void starten().then(zoomStarten)
    addEventListener('keydown', zoomtaste, true)
    const fenster = getCurrentWindow()
    const abmelden = [
      listen<string>('projekt-geaendert', (e) => e.payload === useProjekt.getState().projekt?.pfad && abgleichen()),
      fenster.onCloseRequested(async (e) => {
        e.preventDefault()
        // Auch wenn das Speichern hängt, soll sich das Fenster schließen lassen.
        await Promise.race([allesSichern(), new Promise((ok) => setTimeout(ok, 5000))]).catch(() => {})
        await fenster.destroy()
      }),
    ]
    addEventListener('focus', abgleichen)
    addEventListener('keydown', taste)
    addEventListener('dragover', keineDatei)
    addEventListener('drop', keineDatei)
    return () => {
      removeEventListener('keydown', zoomtaste, true)
      removeEventListener('keydown', taste)
      removeEventListener('dragover', keineDatei)
      removeEventListener('drop', keineDatei)
      removeEventListener('focus', abgleichen)
      abmelden.forEach((a) => void a.then((f) => f()))
    }
  }, [])
  return (
    <div className="app">
      {projekt && <Kopfleiste />}
      {meldung && (
        <div className="meldung" role="status">
          <span className="fuellung">{meldung}</span>
          <button className="knopf" aria-label="Meldung schließen" onClick={() => useMeldung.setState({ text: '' })}><Symbol name="zu" groesse={12} /></button>
        </div>
      )}
      {projekt ? <Slots key={projekt.pfad} /> : bereit && <Startseite />}
      {projekt && <Probleme />}
      {projekt && <Statusleiste />}
      {projekt && <ClaudeEbene key={`claude ${projekt.pfad}`} />}
      <FrageDialog />
    </div>
  )
}
