// Führt zwei Fassungen einer Datei zusammen, die vom selben Text ausgehen: deine und die von Claude.
import { diff } from '@codemirror/merge'

type Stueck = { von: number; bis: number; zeilen: string[] }

/** Jede verschiedene Zeile wird zu einem Zeichen. So vergleicht `diff` ganze Zeilen. */
function geaendert(alt: string[], neu: string[]): Stueck[] | null {
  const nummern = new Map<string, string>()
  const kurz = (zeilen: string[]) => zeilen.map((z) => {
    let c = nummern.get(z)
    if (!c) { const n = nummern.size + 1; nummern.set(z, (c = String.fromCharCode(n < 0xd800 ? n : n + 0x800))) }
    return c
  }).join('')
  const a = kurz(alt), b = kurz(neu)
  if (nummern.size > 60_000) return null
  return diff(a, b).map((c) => ({ von: c.fromA, bis: c.toA, zeilen: neu.slice(c.fromB, c.toB) }))
}

/** `null`, wenn beide dieselbe Stelle geändert haben. Mit `vorrang` gewinnt dort Claude, alles andere bleibt. */
export function verschmelzen(basis: string, meins: string, claudes: string, vorrang = false): string | null {
  const b = basis.split('\n'), m = geaendert(b, meins.split('\n')), c = geaendert(b, claudes.split('\n'))
  if (!m || !c) return vorrang ? claudes : null
  const aus: string[] = []
  let ort = 0
  while (m.length || c.length) {
    const von = Math.min(m[0]?.von ?? Infinity, c[0]?.von ?? Infinity)
    let bis = von
    const gruppe: [Stueck[], Stueck[]] = [[], []]
    // Was sich berührt, gehört zusammen.
    for (let weiter = true; weiter;) {
      weiter = false
      for (const [i, liste] of [m, c].entries()) {
        while (liste[0] && liste[0].von <= bis) { bis = Math.max(bis, liste[0].bis); gruppe[i].push(liste.shift()!); weiter = true }
      }
    }
    const fassung = (stuecke: Stueck[]) => {
      const zeilen: string[] = []
      let p = von
      for (const s of stuecke) { zeilen.push(...b.slice(p, s.von), ...s.zeilen); p = s.bis }
      return [...zeilen, ...b.slice(p, bis)]
    }
    const [meine, seine] = gruppe.map(fassung)
    if (gruppe[0].length && gruppe[1].length && meine.join('\n') !== seine.join('\n') && !vorrang) return null
    aus.push(...b.slice(ort, von), ...(gruppe[1].length ? seine : meine))
    ort = bis
  }
  return [...aus, ...b.slice(ort)].join('\n')
}
