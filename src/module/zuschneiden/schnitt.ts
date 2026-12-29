// Der Zuschnitt einer Datei als kleiner Text. So gelten Rückgängig, Punkt im Reiter und Konflikte wie überall.
import { rust, type Rahmen } from '../../gemeinsam/rust'
import type { Ablage } from '../editor/dokumente'
import { bildSchneiden } from './bild'

export type Schnitt = {
  /** Stand der Datei, für den der Zuschnitt gilt. */
  datei: string
  /** Seiten, die wegfallen. */
  weg: number[]
  /** Ausschnitt je Seite. Ein Bild hat nur Seite 1. */
  rahmen: Record<string, Rahmen>
}

export const schnittAblage: Ablage = {
  kennung: '#schnitt',
  ohneEntwurf: true,
  async lesen(projekt, pfad) {
    const stand = await rust.stand(projekt, pfad)
    if (stand === null) throw 'Die Datei gibt es nicht mehr.'
    return { text: JSON.stringify({ datei: stand, weg: [], rahmen: {} } satisfies Schnitt), stand, format: { crlf: false, bom: false } }
  },
  async schreiben(projekt, pfad, text, _format, erwartet, quelle) {
    const { weg, rahmen } = JSON.parse(text) as Schnitt
    if (/\.pdf$/i.test(quelle)) return rust.pdfBeschneiden(projekt, quelle, pfad, weg, Object.fromEntries(Object.entries(rahmen).filter(([n]) => !weg.includes(Number(n)))), erwartet)
    const bytes = await rust.dateiRoh(projekt, quelle)
    return rust.bildSchreiben(projekt, pfad, rahmen[1] ? await bildSchneiden(bytes, quelle, rahmen[1]) : bytes, erwartet)
  },
}

/** Welche Seite nach dem Speichern an der Stelle von `seite` steht. */
export const seiteDanach = (seite: number, weg: number[]) => seite - weg.filter((n) => n < seite).length

export const RAND = 0.002
/** Bringt einen Rahmen in die richtige Reihenfolge und auf das Blatt. */
export function ordnen([a, b, c, d]: Rahmen): Rahmen {
  const f = (z: number) => Math.round(Math.min(1, Math.max(0, z)) * 1e6) / 1e6
  return [f(Math.min(a, c)), f(Math.min(b, d)), f(Math.max(a, c)), f(Math.max(b, d))]
}
/** Verschiebt, ohne die Größe zu ändern. */
export function schieben([l, o, r, u]: Rahmen, x: number, y: number): Rahmen {
  const dx = Math.min(1 - r, Math.max(-l, x)), dy = Math.min(1 - u, Math.max(-o, y))
  return ordnen([l + dx, o + dy, r + dx, u + dy])
}
