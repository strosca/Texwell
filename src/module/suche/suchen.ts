import type { Projekttext } from '../../gemeinsam/rust'

export type Treffer = { pfad: string; zeile: number; von: number; bis: number; text: string }
export type Suchart = { gross: boolean; regex: boolean }
export const HOECHSTENS = 1000

/** Wirft bei einem ungültigen Regex. */
export function suchen(texte: Projekttext[], wort: string, art: Suchart): Treffer[] {
  if (!wort) return []
  const muster = new RegExp(art.regex ? wort : wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), art.gross ? 'gu' : 'giu')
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
