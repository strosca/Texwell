// Formatiert die Datei, die gerade im Editor offen ist (Strg+Alt+F). Strg+Z nimmt es zurück.
import { isolateHistory } from '@codemirror/commands'
import { melden } from '../../gemeinsam/meldung'
import { dokument, useDokumente } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { leerraumAenderungen, ordnen } from './ordnen'

const formatierbar = (pfad: string) => {
  const d = dokument(pfad)
  return d && !useDokumente.getState().offen[pfad]?.manuell && /\.(tex|ltx|sty|cls|tikz|bib)$/i.test(pfad) ? d : null
}
const geordnet = (pfad: string, text: string) => ordnen(text, { bib: /\.bib$/i.test(pfad) })

/** An wie vielen Stellen das Formatieren etwas ändern würde. 0 auch dann, wenn es gerade nicht geht. */
export function unordentlich(pfad: string) {
  const text = formatierbar(pfad)?.text
  if (!text) return 0
  const e = geordnet(pfad, text)
  return 'problem' in e ? 0 : leerraumAenderungen(text, e.text)?.length ?? 0
}

export function formatieren() {
  const { aktiv } = useDokumente.getState(), d = formatierbar(aktiv)
  if (!d) return melden('Formatieren geht nur in LaTeX-Dateien. Öffne erst eine im Editor.')
  const alt = d.text, e = geordnet(aktiv, alt)
  if ('problem' in e) {
    const { zeile, text } = e.problem
    if (!zeile) return melden(text)
    void springen(aktiv, zeile).catch(melden)
    return melden(`Zeile ${zeile}: ${text} Behebe das zuerst, dann lässt sich die Datei formatieren.`)
  }
  const changes = leerraumAenderungen(alt, e.text)
  if (!changes) return melden('Diese Datei lässt sich nicht sicher formatieren. Es wurde nichts geändert.')
  if (!changes.length) return melden('Ist schon ordentlich.')
  d.view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'format' })
  melden('Formatiert. Mit Strg+Z im Text kommst du zurück.')
}
