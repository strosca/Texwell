// Wann automatisch kompiliert wird: in Schreibpausen und nicht mitten in etwas Halbfertigem. Reine Funktionen.
import { ordnen } from '../formatieren/ordnen'

/** Ist im Text gerade etwas offen, wartet Texwell so lange. Danach darf der Fehler zu sehen sein. */
export const GEDULD = 15000
/** Nach dem Verlassen des Textes, und wenn jemand anderes Dateien ändert. */
const KURZ = 800

/** Wie lange Ruhe sein muss. Je länger ein Lauf dauert, desto länger wartet Texwell. */
export function pause(dauerMs: number, { schreibt, offen }: { schreibt: boolean; offen: boolean }) {
  if (offen) return GEDULD
  return schreibt ? Math.min(4000, Math.max(1500, dauerMs / 2)) : KURZ
}

/** Was am Text noch nicht fertig ist. Leer, wenn nichts auffällt. Ohne Zeilennummern, damit es vergleichbar bleibt. */
export function halbfertig(text: string, cursor: number): string {
  const davor = text.slice(0, cursor), danach = text.slice(cursor)
  // Mitten in `\ref{}` oder `\begin{}`: Das Argument fehlt noch.
  if (/\\[a-zA-Z]+\*?(\[[^\]\n]*\])?\{$/.test(davor) && danach.startsWith('}')) return 'Ein Argument ist noch leer.'
  const absatz = davor.slice(davor.search(/\n[ \t]*\n(?![\s\S]*\n[ \t]*\n)/) + 1) + danach.split(/\n[ \t]*\n/)[0]
  const dollar = absatz.replace(/\\[^]/g, '').replace(/%.*/g, '').match(/\$/g)?.length ?? 0
  if (dollar % 2) return 'Eine Formel ist noch offen.'
  const e = ordnen(text)
  return 'problem' in e && e.problem.zeile ? e.problem.text.replace(/ In Zeile \d+ .*$/, '') : ''
}
