// Ordnet die Stände wie in GitHub an: Zeit von unten nach oben, jeder Ast in einer eigenen Spur.

export type Knoten = { id: number; eltern: number | null }
export type Kante = { von: number; bis: number; spur: number; ziel: number }
export type Graph = { spuren: number[]; kanten: Kante[]; breite: number }

/** `knoten`: neueste zuerst. Die Linie, auf der `spitze` liegt, bekommt die Spur ganz links. */
export function graph(knoten: Knoten[], spitze: number | null): Graph {
  const zeile = new Map(knoten.map((k, i) => [k.id, i]))
  const linie = new Set<number>()
  for (let id = spitze; id !== null && zeile.has(id); id = knoten[zeile.get(id)!].eltern) linie.add(id)
  const spuren: number[] = [], kanten: Kante[] = []
  /** Auf welchen Stand jede Spur wartet. */
  const wartet: (number | null)[] = [null]
  for (const k of knoten) {
    let spur = 0
    if (!linie.has(k.id)) {
      spur = wartet.indexOf(k.id, 1)
      if (spur < 0) spur = wartet.indexOf(null, 1)
      if (spur < 0) spur = wartet.length
    }
    spuren.push(spur)
    for (let i = 1; i < wartet.length; i++) if (wartet[i] === k.id) wartet[i] = null
    if (spur) wartet[spur] = k.eltern !== null && zeile.has(k.eltern) ? k.eltern : null
  }
  knoten.forEach((k, i) => {
    const bis = k.eltern === null ? undefined : zeile.get(k.eltern)
    if (bis !== undefined) kanten.push({ von: i, bis, spur: spuren[i], ziel: spuren[bis] })
  })
  return { spuren, kanten, breite: Math.max(0, ...spuren) + 1 }
}
