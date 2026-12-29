// Suchfeld über einem PDF. Gesucht wird mit PDF.js, alle Treffer sind im Text markiert.
import { useEffect, useRef, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import type { Ansicht, Fund } from './ansicht'

export function PdfSuche({ ansicht, fund, schliessen }: { ansicht: () => Ansicht | null; fund: Fund; schliessen: () => void }) {
  const [wort, setWort] = useState('')
  const feld = useRef<HTMLInputElement>(null)
  useEffect(() => {
    feld.current!.focus()
    return () => ansicht()?.suchen('')
  }, [])
  const weiter = (zurueck = false) => ansicht()?.suchen(wort, zurueck ? 'zurueck' : 'weiter')
  return (
    <div className="pdf-suche" role="search">
      <div className="feld">
        <input
          ref={feld} aria-label="Im PDF suchen" placeholder="Im PDF suchen" value={wort} spellCheck={false}
          onChange={(e) => { setWort(e.target.value); ansicht()?.suchen(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') weiter(e.shiftKey); else if (e.key === 'Escape') schliessen() }}
        />
        <span className="zahl" role="status">{wort && (fund.gesamt ? `${fund.nr} von ${fund.gesamt}` : fund.sucht ? '' : 'kein Treffer')}</span>
      </div>
      <button className="knopf" title="Voriger Treffer (Umschalt+Eingabe)" aria-label="Voriger Treffer" onClick={() => weiter(true)}>↑</button>
      <button className="knopf" title="Nächster Treffer (Eingabe)" aria-label="Nächster Treffer" onClick={() => weiter()}>↓</button>
      <button className="knopf" title="Suche schließen (Esc)" aria-label="PDF-Suche schließen" onClick={schliessen}><Symbol name="zu" groesse={12} /></button>
    </div>
  )
}

/** Strg+F, solange das PDF im Mittelpunkt steht. */
export const suchtaste = (oeffnen: () => void) => (e: React.KeyboardEvent) => {
  if (!e.ctrlKey || e.shiftKey || e.key.toLowerCase() !== 'f') return
  e.preventDefault()
  oeffnen()
}
