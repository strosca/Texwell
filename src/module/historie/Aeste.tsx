// Linien und Punkte eines Graphen, links neben den Zeilen. Für die Historie und für Git.
import type { Graph } from './graph'

const SPUR = 16, RAND = 14
export const ZEILE = 48
const farbe = (spur: number) => `var(--ast-${spur % 5})`
const x = (spur: number) => RAND + spur * SPUR
const y = (zeile: number) => zeile * ZEILE + ZEILE / 2

/** So viel Platz brauchen die Linien links vom Text. */
export const platz = (g: Graph) => x(g.breite - 1) + RAND

/** `jetzt`: Zeile mit dem, was noch nicht festgehalten ist. `kopf`: Zeile mit dem großen Punkt. */
export function Aeste({ g, jetzt, kopf }: { g: Graph; jetzt: number; kopf: number }) {
  return (
    <svg width={platz(g)} height={g.spuren.length * ZEILE} aria-hidden="true">
      {g.kanten.map(({ von, bis, spur, ziel, frueh }) => {
        const [a, b, oben, unten] = [x(spur), x(ziel), y(von), y(bis)]
        const weg = spur === ziel ? `V${unten}`
          : frueh ? `C${a} ${oben + ZEILE / 2} ${b} ${oben + ZEILE / 4} ${b} ${oben + ZEILE * 0.75}V${unten}`
          : `V${unten - ZEILE * 0.75}C${a} ${unten - ZEILE * 0.25} ${b} ${unten - ZEILE * 0.5} ${b} ${unten}`
        return <path key={`${von}-${bis}`} style={{ stroke: farbe(frueh ? ziel : spur) }} className={von === jetzt ? 'offen' : ''} d={`M${a} ${oben}${weg}`} />
      })}
      {g.spuren.map((spur, i) => <circle key={i} cx={x(spur)} cy={y(i)} r={i === kopf ? 6 : 4.5} style={{ stroke: farbe(spur), fill: i === jetzt ? 'var(--flaeche)' : farbe(spur) }} />)}
    </svg>
  )
}
