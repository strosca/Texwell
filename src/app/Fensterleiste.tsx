// Ersetzt die Titelleiste von Windows: Knöpfe des Fensters und Flächen, an denen es sich ziehen lässt.
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { melden } from '../gemeinsam/meldung'

const los = (tun: Promise<unknown>) => void tun.catch(melden)

/** Beim Ziehen verschluckt Windows den Klick. Offene Menüs sollen sich trotzdem schließen. */
const menuesZu = (e: MouseEvent<HTMLElement>) => {
  if (e.button === 0 && !(e.target as Element).closest('button, .menue')) e.currentTarget.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
}
/** Für jede Leiste ganz oben. Tauri kümmert sich um Ziehen und Doppelklick, Knöpfe bleiben Knöpfe. */
export const ziehbar = { 'data-tauri-drag-region': 'deep', onMouseDown: menuesZu }

export function Fensterknoepfe() {
  const [gross, setGross] = useState(false)
  useEffect(() => {
    const fenster = getCurrentWindow()
    const lesen = () => void fenster.isMaximized().then(setGross, () => {})
    lesen()
    const ab = fenster.onResized(lesen)
    return () => void ab.then((f) => f())
  }, [])
  const f = getCurrentWindow()
  return (
    <span className="fensterknoepfe">
      <button tabIndex={-1} title="Minimieren" aria-label="Minimieren" onClick={() => los(f.minimize())}><svg className="symbol" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5h10" /></svg></button>
      <button tabIndex={-1} title={gross ? 'Verkleinern' : 'Maximieren'} aria-label={gross ? 'Verkleinern' : 'Maximieren'} onClick={() => los(f.toggleMaximize())}>
        <svg className="symbol" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={gross ? 'M3.5 5.5h7v7h-7zM5.5 5.5v-2h7v7h-2' : 'M3.5 3.5h9v9h-9z'} /></svg>
      </button>
      <button tabIndex={-1} className="schliessen" title="Schließen" aria-label="Fenster schließen" onClick={() => los(f.close())}><svg className="symbol" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg></button>
    </span>
  )
}

/** Leiste ohne Projekt, auf der Startseite. */
export const Fensterleiste = ({ children }: { children?: ReactNode }) => <div className="fensterleiste" {...ziehbar}>{children}<Fensterknoepfe /></div>
