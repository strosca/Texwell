import { EditorView } from '@codemirror/view'
import { useDeferredValue, useMemo } from 'react'
import { dateiOeffnen } from '../../app/anordnung'
import { dokument, useDokumente } from './dokumente'
import { gliederung } from './gliederung'

export function GliederungReiter() {
  const aktiv = useDokumente((s) => s.aktiv)
  // Jeder Schnappschuss ist ein neues Objekt, auch direkt nach dem Laden.
  const stand = useDeferredValue(useDokumente((s) => s.offen[s.aktiv]))
  const punkte = useMemo(() => gliederung(dokument(aktiv)?.text ?? ''), [aktiv, stand])
  if (!punkte.length) return <div className="leer"><p>{aktiv ? 'Diese Datei hat keine Überschriften.' : 'Hier erscheinen die Überschriften der geöffneten Datei.'}</p></div>
  const springen = (zeile: number) => {
    const view = dokument(aktiv)?.view
    if (!view) return
    dateiOeffnen(aktiv)
    const anker = view.state.doc.line(Math.min(zeile, view.state.doc.lines)).from
    view.dispatch({ selection: { anchor: anker }, effects: EditorView.scrollIntoView(anker, { y: 'start', yMargin: 40 }) })
    view.focus()
  }
  return (
    <nav className="baum" aria-label="Gliederung">
      <div className="liste">
        {punkte.map((p, i) => (
          <button key={i} className="zeile" style={{ paddingLeft: 10 + p.tiefe * 14 }} title={p.titel} onClick={() => springen(p.zeile)}>
            <span>{p.titel}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}
