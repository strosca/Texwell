// Findet einen Text aus dem LaTeX im fertigen PDF, für den Rahmen in der Vorschau.
import type { PDFDocumentProxy } from 'pdfjs-dist'

/** Kästen in PDF-Maßen, einer pro Zeile. */
export type Fundstelle = { seite: number; kaesten: [number, number, number, number][] }

const UMLAUT: Record<string, string> = { a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' }
/** Nur Buchstaben und Ziffern: Abstände, Trennstriche und Befehle sehen im PDF anders aus. */
export const kern = (t: string) => t
  .replace(/\\"\{?([aouAOU])\}?/g, (_, b: string) => UMLAUT[b]).replace(/\\ss(?![a-zA-Z])/g, 'ß').replace(/\\[a-zA-Z]+\*?/g, ' ')
  .normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '')

type Stueck = { str: string; transform: number[]; width: number; height: number }

/** Alle Stellen auf einer Seite. Getrennt zu testen, weil PDF.js dafür nicht nötig ist. */
export function suchen(stuecke: Stueck[], gesucht: string): Fundstelle['kaesten'][] {
  const ziel = kern(gesucht), funde: Fundstelle['kaesten'][] = []
  if (!ziel) return funde
  let text = ''
  const woher: [number, number][] = []
  stuecke.forEach((s, nr) => [...s.str].forEach((z, i) => { for (const k of kern(z)) { text += k; woher.push([nr, i]) } }))
  for (let ab = text.indexOf(ziel); ab >= 0; ab = text.indexOf(ziel, ab + ziel.length)) {
    const kaesten: Fundstelle['kaesten'] = []
    for (let i = ab; i < ab + ziel.length;) {
      const nr = woher[i][0], erstes = woher[i][1]
      let letztes = erstes
      for (; i < ab + ziel.length && woher[i][0] === nr; i++) letztes = woher[i][1]
      const { str, transform: [, , , , x, y], width, height } = stuecke[nr], breite = width / [...str].length
      const neu: [number, number, number, number] = [x + erstes * breite, y - height * 0.25, x + (letztes + 1) * breite, y + height * 0.85]
      // Stücke derselben Zeile werden ein Kasten.
      const davor = kaesten.at(-1)
      if (davor && Math.abs(davor[1] - neu[1]) < height * 0.6) { davor[0] = Math.min(davor[0], neu[0]); davor[1] = Math.min(davor[1], neu[1]); davor[2] = Math.max(davor[2], neu[2]); davor[3] = Math.max(davor[3], neu[3]) }
      else kaesten.push(neu)
    }
    funde.push(kaesten)
  }
  return funde
}

export async function fundstellen(buch: PDFDocumentProxy, gesucht: string): Promise<Fundstelle[]> {
  const liste: Fundstelle[] = []
  for (let seite = 1; seite <= buch.numPages; seite++) {
    const { items } = await (await buch.getPage(seite)).getTextContent()
    liste.push(...suchen(items.filter((i): i is typeof i & Stueck => 'str' in i), gesucht).map((kaesten) => ({ seite, kaesten })))
  }
  return liste
}
