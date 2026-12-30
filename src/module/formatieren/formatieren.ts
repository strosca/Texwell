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

export type Befund = { /** So viele Stellen würden sich ändern. */ stellen: number; /** Warum es gerade nicht geht. */ problem: string }
/** Sieht nach, ohne etwas zu ändern. `null`: Diese Datei wird nicht formatiert. */
export function pruefen(pfad: string): Befund | null {
  const d = formatierbar(pfad)
  if (!d) return null
  const text = d.text, e = geordnet(pfad, text)
  if ('problem' in e) return { stellen: 0, problem: `${e.problem.zeile ? `Zeile ${e.problem.zeile}: ` : ''}${e.problem.text}` }
  const n = leerraumAenderungen(text, e.text)
  return n && { stellen: n.length, problem: '' }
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
