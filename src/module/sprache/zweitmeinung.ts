// Was LTeX+ nicht kennt, prüft das Wörterbuch von Windows noch einmal. Erst wenn beide ablehnen, ist es ein Fund.
import { wortteile } from './text'

/** Kleine Wörter: Steht so eines in einem langen Wort, fehlt eher ein Leerzeichen („Derversuch“, „Messungwurde“). */
const KLEIN = new Set(`der die das den dem des ein eine einen einem einer und oder mit von bei aus für auf ist sind war waren wird werden wurde wurden hat haben hatte hatten kann können konnte konnten
muss müssen musste mussten soll sollen sollte sollten nicht auch nur noch sich durch nach über unter wenn dann dass weil aber als wie zum zur vom beim ins ans man wir sie er es ich ihr sehr mehr diese dieser dieses diesen`.split(/\s+/))
const gross = (w: string) => w[0].toUpperCase() + w.slice(1)

/** Wo sich ein langes Wort in zwei teilen lässt: „Ruhephasen“ in „Ruhe“ und „Phasen“. Der vordere Teil darf ein Fugenzeichen haben. */
export function teilungen(wort: string): { vorn: string[]; hinten: string }[] {
  if (wort.length < 9 || !/^\p{Lu}\p{Ll}+$/u.test(wort)) return []
  const liste = []
  for (let i = 3; i <= wort.length - 5; i++) {
    const vorn = wort.slice(0, i), hinten = wort.slice(i)
    if ((KLEIN.has(vorn.toLowerCase()) && vorn !== 'Ist') || KLEIN.has(hinten)) continue
    liste.push({ vorn: [vorn, ...(i > 5 ? ['s', 'n', 'en', 'es'] : []).filter((f) => vorn.endsWith(f)).map((f) => vorn.slice(0, -f.length))], hinten: gross(hinten) })
  }
  return liste
}

/** Nachnamen aus den Literaturdateien, auch mit Genitiv-s. Wer zitiert wird, ist richtig geschrieben. */
export function zitierteNamen(bib: string[]): Set<string> {
  const namen = new Set<string>()
  for (const t of bib) for (const [, , a, b] of t.matchAll(/\b(author|editor)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)")/gi))
    for (const n of (a ?? b).replace(/[{}]/g, '').match(/\p{Lu}[\p{L}]{2,}/gu) ?? []) namen.add(n).add(`${n}s`)
  return namen
}

/** Welche dieser Wörter in Ordnung sind. `unbekannt` fragt Windows, `null` heißt: Die Sprache fehlt dort. */
export async function inOrdnung(woerter: string[], buch: ReadonlySet<string>, unbekannt: (w: string[]) => Promise<string[] | null>): Promise<Set<string>> {
  const plan = new Map([...new Set(woerter)].map((w) => [w, { teile: wortteile(w, buch), geteilt: teilungen(w) }]))
  if (!plan.size) return new Set()
  const fragen = new Set([...plan].flatMap(([w, p]) => [w, ...(p.teile ?? []), ...p.geteilt.flatMap((g) => [...g.vorn, g.hinten])]))
  const schlecht = await unbekannt([...fragen])
  if (!schlecht) return new Set()
  const falsch = new Set(schlecht), gut = (w: string) => !falsch.has(w)
  return new Set([...plan].filter(([w, p]) => gut(w) || p.teile?.every(gut) || p.geteilt.some((g) => gut(g.hinten) && g.vorn.some(gut))).map(([w]) => w))
}
