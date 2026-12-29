// Lage und Maße von Elementen, alles in Bildpunkten des Fensters.
import { SVG, runden } from './svg'

export type Kasten = { l: number; o: number; r: number; u: number }
export type Punkt = { x: number; y: number }

const UNSICHTBAR = new Set(['defs', 'style', 'metadata', 'title', 'desc', 'clipPath', 'mask', 'symbol', 'linearGradient', 'radialGradient', 'pattern', 'marker', 'filter', 'namedview', 'animate', 'animateTransform', 'set'])
const GRUPPEN = new Set(['g', 'a', 'switch', 'svg'])

export const istElement = (e: Element): e is SVGGraphicsElement => e.namespaceURI === SVG && !UNSICHTBAR.has(e.localName)
export const istGruppe = (e: Element) => GRUPPEN.has(e.localName)
export const kinder = (e: Element) => [...e.children].filter(istElement)
/** Die gezeichneten Teile: das Element selbst oder alles in der Gruppe. */
export const blaetter = (e: Element): SVGGraphicsElement[] => (istGruppe(e) ? kinder(e).flatMap(blaetter) : istElement(e) ? [e] : [])

export const vereinen = (liste: (Kasten | null)[]) =>
  liste.reduce<Kasten | null>((a, b) => (!a || !b ? (a ?? b) : { l: Math.min(a.l, b.l), o: Math.min(a.o, b.o), r: Math.max(a.r, b.r), u: Math.max(a.u, b.u) }), null)

export function abbilden(m: DOMMatrix, k: Kasten): Kasten {
  const p = [[k.l, k.o], [k.r, k.o], [k.l, k.u], [k.r, k.u]].map(([x, y]) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }))
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y)
  return { l: Math.min(...xs), o: Math.min(...ys), r: Math.max(...xs), u: Math.max(...ys) }
}

/** `transform` als Matrix, egal ob als Attribut oder in CSS. */
export function matrix(e: Element) {
  const t = getComputedStyle(e).transform
  return new DOMMatrix(t === 'none' ? undefined : t)
}
export const schirm = (e: SVGGraphicsElement) => DOMMatrix.fromMatrix(e.getScreenCTM() ?? undefined)
export const massstab = (m: DOMMatrix) => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))

export function matrixSetzen(e: SVGElement, m: DOMMatrix) {
  e.style.removeProperty('transform')
  if (!e.getAttribute('style')) e.removeAttribute('style')
  const z = [m.a, m.b, m.c, m.d, m.e, m.f].map((n) => runden(n, 5))
  if (z.join() === '1,0,0,1,0,0') e.removeAttribute('transform')
  else e.setAttribute('transform', z.slice(0, 4).join() === '1,0,0,1' ? `translate(${z[4]} ${z[5]})` : `matrix(${z.join(' ')})`)
}

const verweis = (wert: string) => /url\(["']?#([^"')]+)/.exec(wert)?.[1]

function ausschnitt(e: SVGGraphicsElement, stil: CSSStyleDeclaration): Kasten | null {
  const id = verweis(stil.clipPath)
  const clip = id && (e.getRootNode() as ShadowRoot).getElementById(id)
  if (!clip || clip.getAttribute('clipPathUnits') === 'objectBoundingBox') return null
  const m = schirm(e)
  return vereinen(kinder(clip).map((k) => {
    const b = k.getBBox()
    return abbilden(m.multiply(matrix(k)), { l: b.x, o: b.y, r: b.x + b.width, u: b.y + b.height })
  }))
}

/** Was zu sehen ist: mit Linienbreite, aber ohne das, was ein Ausschnitt verdeckt. */
export function kasten(e: SVGGraphicsElement): Kasten | null {
  const stil = getComputedStyle(e)
  if (stil.display === 'none') return null
  let k: Kasten | null
  if (istGruppe(e)) k = vereinen(kinder(e).map(kasten))
  else {
    const b = e.getBBox()
    const zahl = (n: string) => Number(e.getAttribute(n)) || 0
    const halb = stil.stroke !== 'none' && !['use', 'image', 'text', 'foreignObject'].includes(e.localName) ? (parseFloat(stil.strokeWidth) || 0) / 2 : 0
    if (!b.width && !b.height && !halb) return null
    let dx = halb, dy = halb
    if (e.localName === 'line' && stil.strokeLinecap === 'butt') {
      const x = zahl('x2') - zahl('x1'), y = zahl('y2') - zahl('y1'), l = Math.hypot(x, y) || 1
      dx = (halb * Math.abs(y)) / l
      dy = (halb * Math.abs(x)) / l
    }
    // Pfeilspitzen sind so breit wie vier Linien.
    if (stil.markerEnd !== 'none' || stil.markerStart !== 'none') dx = dy = halb * 4
    k = abbilden(schirm(e), { l: b.x - dx, o: b.y - dy, r: b.x + b.width + dx, u: b.y + b.height + dy })
  }
  const clip = k && ausschnitt(e, stil)
  if (!k || !clip) return k
  const s = { l: Math.max(k.l, clip.l), o: Math.max(k.o, clip.o), r: Math.min(k.r, clip.r), u: Math.min(k.u, clip.u) }
  return s.l < s.r && s.o < s.u ? s : null
}

/** Weniger Punkte, gleiche Form (Ramer-Douglas-Peucker). */
export function ausduennen(p: Punkt[], toleranz: number): Punkt[] {
  if (p.length < 3) return p
  const a = p[0], b = p[p.length - 1], l = Math.hypot(b.x - a.x, b.y - a.y)
  let weit = 0, nr = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = l ? Math.abs((b.x - a.x) * (a.y - p[i].y) - (a.x - p[i].x) * (b.y - a.y)) / l : Math.hypot(p[i].x - a.x, p[i].y - a.y)
    if (d > weit) [weit, nr] = [d, i]
  }
  return weit <= toleranz ? [a, b] : [...ausduennen(p.slice(0, nr + 1), toleranz).slice(0, -1), ...ausduennen(p.slice(nr), toleranz)]
}

/** Weiche Kurve durch alle Punkte. */
export function kurve(p: Punkt[]): string {
  const z = (q: Punkt) => `${runden(q.x, 3)} ${runden(q.y, 3)}`
  let d = `M${z(p[0])}`
  for (let i = 0; i < p.length - 1; i++) {
    const [v, a, b, n] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]]
    d += ` C${z({ x: a.x + (b.x - v.x) / 6, y: a.y + (b.y - v.y) / 6 })} ${z({ x: b.x - (n.x - a.x) / 6, y: b.y - (n.y - a.y) / 6 })} ${z(b)}`
  }
  return d
}
