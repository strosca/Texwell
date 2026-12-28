import { EditorView } from '@codemirror/view'
import { dateiOeffnen } from '../../app/anordnung'
import { useProjekt } from '../projekt/projekt'
import { Dokument } from './dokumente'

/** Öffnet eine Datei an einer Zeile. Mit `von` und `bis` wird die Stelle in der Zeile markiert. */
export async function springen(pfad: string, zeile: number, von = 0, bis = von) {
  const projekt = useProjekt.getState().projekt
  if (!projekt) return
  dateiOeffnen(pfad)
  const { view } = await Dokument.oeffnen(projekt.pfad, pfad)
  // Ein neuer Reiter hängt den Editor erst gleich ein. Vorher lässt sich nicht scrollen.
  for (let i = 0; i < 60 && !view.dom.clientHeight; i++) await new Promise((ok) => setTimeout(ok, 16))
  const z = view.state.doc.line(Math.min(Math.max(1, zeile), view.state.doc.lines))
  const anchor = Math.min(z.from + von, z.to), head = Math.min(z.from + bis, z.to)
  view.dispatch({ selection: { anchor, head }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
  // Kommt der Reiter gerade erst nach vorn, ist er noch unsichtbar und nimmt keinen Fokus an.
  for (let i = 0; i < 30; i++) {
    view.focus()
    if (view.hasFocus) return
    await new Promise((ok) => setTimeout(ok, 16))
  }
}
