// Das eigene Fenster des PDFs: eine schmale Leiste, darunter dieselbe Ansicht wie im Reiter.
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { Fensterknoepfe, ziehbar } from '../../app/Fensterleiste'
import { Hinweis } from '../../gemeinsam/Hinweis'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Stelle } from '../../gemeinsam/rust'
import { akzentAnwenden, themaAnwenden } from '../../theme/themen'
import { useKompilieren } from '../kompilieren/kompilieren'
import { useProjekt } from '../projekt/projekt'
import { blatt, wuenschen, type Spiegel } from './fenster'
import { PdfReiter, PdfSeite, PdfWerkzeuge, sucheOeffnen } from './PdfReiter'

let zoom = 100
function uebernehmen(s: Spiegel) {
  themaAnwenden(s.thema)
  akzentAnwenden(s.akzent)
  if (s.zoom !== zoom) void getCurrentWebview().setZoom((zoom = s.zoom) / 100).catch(melden)
  // Nur beim ersten Mal: Danach weiß dieses Fenster selbst, wo gelesen wird.
  if (!useProjekt.getState().projekt) blatt.ort = s.ort
  useProjekt.setState({ projekt: s.projekt })
  useKompilieren.setState(s.lauf)
}

function taste(e: KeyboardEvent) {
  if (!e.ctrlKey || e.altKey) return
  const richtung = { '+': 1, '=': 1, '-': -1, '0': 0 }[e.key], t = e.key.toLowerCase()
  if (richtung !== undefined) wuenschen({ art: 'zoom', richtung })
  else if (t === 'f') sucheOeffnen()
  else if (t === 's' || e.key === 'Enter') wuenschen({ art: 'kompilieren' })
  else return
  e.preventDefault()
  e.stopPropagation()
}

export function PdfFenster() {
  const projekt = useProjekt((s) => s.projekt)
  const haupt = useKompilieren((s) => s.haupt)
  useEffect(() => {
    let uhr: ReturnType<typeof setTimeout>
    const bewegt = () => { clearTimeout(uhr); uhr = setTimeout(() => void rust.pdfFensterMerken().catch(melden), 500) }
    const f = getCurrentWindow()
    const abmelden = [
      listen<Spiegel>('pdf-spiegel', (e) => uebernehmen(e.payload)),
      listen<Stelle>('pdf-markieren', (e) => blatt.ansicht?.markieren(e.payload)),
      f.onMoved(bewegt), f.onResized(bewegt),
    ]
    void Promise.all(abmelden).then(() => wuenschen({ art: 'bereit' }), melden)
    addEventListener('keydown', taste, true)
    return () => { clearTimeout(uhr); removeEventListener('keydown', taste, true); abmelden.forEach((a) => void a.then((g) => g())) }
  }, [])
  return (
    <div className="app pdf-fenster">
      <header className="fensterleiste" {...ziehbar}>
        <span className="titel">{haupt ? haupt.split('/').pop()!.replace(/\.[^.]+$/, '.pdf') : 'PDF'}{projekt && <small>{projekt.name}</small>}</span>
        <PdfSeite />
        <span className="fuellung" />
        <PdfWerkzeuge />
        <Fensterknoepfe />
      </header>
      <main>{projekt && <PdfReiter />}</main>
      <Hinweis />
    </div>
  )
}
