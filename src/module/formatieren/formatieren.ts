// Formatiert die Datei, die gerade im Editor offen ist (Strg+Alt+F). Strg+Z nimmt es zurück.
import { isolateHistory } from '@codemirror/commands'
import { melden } from '../../gemeinsam/meldung'
import { dokument, useDokumente } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { leerraumAenderungen, ordnen } from './ordnen'

export function formatieren() {
  const { aktiv, offen } = useDokumente.getState(), d = dokument(aktiv)
  if (!d || offen[aktiv]?.manuell || !/\.(tex|ltx|sty|cls|tikz|bib)$/i.test(aktiv)) return melden('Formatieren geht nur in LaTeX-Dateien. Öffne erst eine im Editor.')
  const alt = d.text, e = ordnen(alt, { bib: /\.bib$/i.test(aktiv) })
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
