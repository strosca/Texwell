import type { Projekttext } from '../../gemeinsam/rust'

export type Treffer = { pfad: string; zeile: number; von: number; bis: number; text: string }
export type Suchart = { gross: boolean; regex: boolean }
export const HOECHSTENS = 1000

const musterVon = (wort: string, art: Suchart) => new RegExp(art.regex ? wort : wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), art.gross ? 'gu' : 'giu')

/** $1 bis $99 stehen für die Klammern im Regex, $& für den ganzen Treffer, $$ für ein Dollarzeichen. */
const einsetzen = (m: RegExpExecArray, durch: string) =>
  durch.replace(/\$(\$|&|\d{1,2})/g, (ganz, w: string) => (w === '$' ? '$' : w === '&' ? m[0] : Number(w) > 0 && Number(w) < m.length ? m[Number(w)] ?? '' : ganz))

/** Ersetzt Zeile für Zeile dieselben Stellen, die `suchen` findet. */
export function ersetzenIn(text: string, wort: string, durch: string, art: Suchart): { text: string; zahl: number } {
  const muster = musterVon(wort, art)
  let zahl = 0
  const zeilen = text.split('\n').map((zeile) => {
    let neu = '', ab = 0
    for (const m of zeile.matchAll(muster)) {
      if (!m[0]) continue
      zahl++
      neu += zeile.slice(ab, m.index) + (art.regex ? einsetzen(m, durch) : durch)
      ab = m.index + m[0].length
    }
    return neu + zeile.slice(ab)
  })
  return { text: zeilen.join('\n'), zahl }
}

/** Wirft bei einem ungültigen Regex. */
export function suchen(texte: Projekttext[], wort: string, art: Suchart): Treffer[] {
  if (!wort) return []
  const muster = musterVon(wort, art)
  const liste: Treffer[] = []
  for (const t of texte)
    for (const [i, zeile] of t.text.split('\n').entries())
      for (const m of zeile.matchAll(muster)) {
        if (!m[0]) continue
        liste.push({ pfad: t.pfad, zeile: i + 1, von: m.index, bis: m.index + m[0].length, text: zeile })
        if (liste.length >= HOECHSTENS) return liste
      }
  return liste
}
