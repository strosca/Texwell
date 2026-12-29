// SVG-Text einlesen, säubern und wieder schreiben. Dazu die Größe der Seite.
export const SVG = 'http://www.w3.org/2000/svg'
export const XLINK = 'http://www.w3.org/1999/xlink'

const MM: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 }
export const PT = 25.4 / 72
export const runden = (x: number, stellen = 4) => Number(x.toFixed(stellen))

/** Größe in mm, `x` bis `h` ist der sichtbare Ausschnitt in den Einheiten der Zeichnung. */
export type Seite = { breite: number; hoehe: number; x: number; y: number; b: number; h: number }

const laenge = (wert: string | null) => {
  const t = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(wert ?? '')
  const mm = t && Number(t[1]) * (MM[t[2].toLowerCase()] ?? NaN)
  return mm && mm > 0 ? mm : null
}

export function seiteLesen(svg: Element): Seite {
  const kasten = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  const [x, y, b, h] = kasten.length === 4 && kasten.every(Number.isFinite) && kasten[2] > 0 && kasten[3] > 0 ? kasten : [0, 0, 0, 0]
  let breite = laenge(svg.getAttribute('width')), hoehe = laenge(svg.getAttribute('height'))
  // Ohne Angaben gilt wie im Browser: eine Einheit ist ein Bildpunkt, sonst 300 × 150.
  if (!breite) breite = b ? (hoehe ? (hoehe * b) / h : b * MM.px) : 300 * MM.px
  if (!hoehe) hoehe = b ? (breite * h) / b : 150 * MM.px
  if (!b) return { breite, hoehe, x: 0, y: 0, b: breite / MM.px, h: hoehe / MM.px }
  return { breite, hoehe, x, y, b, h }
}

export function seiteSetzen(svg: Element, s: Seite) {
  svg.setAttribute('width', `${runden(s.breite)}mm`)
  svg.setAttribute('height', `${runden(s.hoehe)}mm`)
  svg.setAttribute('viewBox', [s.x, s.y, s.b, s.h].map((z) => runden(z)).join(' '))
}

const VERBOTEN = 'script, iframe, object, embed, link, meta, base, form, audio, video, handler, listener'

/** Entfernt alles, was etwas ausführen oder nachladen könnte. */
function saeubern(svg: Element) {
  svg.querySelectorAll(VERBOTEN).forEach((e) => e.remove())
  for (const e of [svg, ...svg.querySelectorAll('*')])
    for (const a of [...e.attributes]) {
      if (/^on/i.test(a.localName)) e.removeAttributeNode(a)
      else if (/^(href|src|to|from|values)$/i.test(a.localName) && /^\s*(javascript|vbscript|data:text)/i.test(a.value.replace(/[\u0000-\u0020]/g, ''))) e.removeAttributeNode(a)
    }
}

export type Gelesen = { svg: SVGSVGElement; davor: string; danach: string }

/** Was vor und nach dem Element steht (etwa `<?xml …?>`), bleibt beim Schreiben erhalten. */
export function einlesen(text: string): Gelesen {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (doc.querySelector('parsererror') || svg.namespaceURI !== SVG || svg.localName !== 'svg') throw new Error('Diese Datei ist kein gültiges SVG. In der Ansicht „Text“ lässt sie sich reparieren.')
  saeubern(svg)
  const von = text.search(/<(?:[\w-]+:)?svg[\s>]/), bis = text.lastIndexOf('>', text.length)
  const ende = text.slice(0, bis + 1).lastIndexOf('</')
  const zu = ende >= 0 ? text.indexOf('>', ende) + 1 : bis + 1
  return { svg: svg as unknown as SVGSVGElement, davor: text.slice(0, Math.max(0, von)), danach: text.slice(zu) }
}

export const schreiben = (g: Gelesen, svg: Element = g.svg) => g.davor + new XMLSerializer().serializeToString(svg) + g.danach

export const leereZeichnung = (breite = 100, hoehe = 60) =>
  `<svg xmlns="${SVG}" width="${breite}mm" height="${hoehe}mm" viewBox="0 0 ${breite} ${hoehe}">\n</svg>\n`

export const STRICHE = { durch: 'Durchgezogen', gestrichelt: 'Gestrichelt', gepunktet: 'Gepunktet', strichpunkt: 'Strichpunkt' } as const
export type Strich = keyof typeof STRICHE
/** Muster im Verhältnis zur Linienbreite. */
export const strichmuster = (art: Strich, breite: number) =>
  art === 'durch' ? 'none' : { gestrichelt: [4, 3], gepunktet: [0, 2.2], strichpunkt: [6, 2.5, 1, 2.5] }[art].map((z) => runden(z * breite)).join(' ')
export function stricherkennen(muster: string, breite: number): Strich {
  const z = muster.split(/[\s,]+/).map(parseFloat).filter(Number.isFinite)
  if (!z.length || z.every((n) => !n)) return 'durch'
  return z.length >= 4 ? 'strichpunkt' : z[0] <= breite * 1.2 ? 'gepunktet' : 'gestrichelt'
}

/** `rgb(1, 2, 3)` für ein Farbfeld. Verläufe und „keine“ ergeben null. */
export function hexfarbe(farbe: string): string | null {
  const z = /^rgba?\(([^)]+)\)$/.exec(farbe)?.[1].split(/[\s,/]+/).map(Number)
  if (!z || z[3] === 0) return null
  return '#' + z.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
}

/** Für das PDF: Größe in pt, nichts ragt über die Seite. */
export function druckfassung(svg: Element) {
  const s = seiteLesen(svg), breite = s.breite / PT, hoehe = s.hoehe / PT
  const kopie = svg.cloneNode(true) as SVGSVGElement
  if (!kopie.hasAttribute('viewBox')) kopie.setAttribute('viewBox', `0 0 ${s.b} ${s.h}`)
  kopie.setAttribute('width', `${breite}pt`)
  kopie.setAttribute('height', `${hoehe}pt`)
  kopie.style.overflow = 'hidden'
  return { svg: new XMLSerializer().serializeToString(kopie), breite, hoehe }
}
