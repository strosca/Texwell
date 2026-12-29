// Die Zeichenfläche: zeigt ein SVG und ändert es mit Maus und Tastatur.
// Das SVG liegt in einem eigenen Schattenbaum. So wirken Stile darin nicht auf Texwell und umgekehrt.
import { abbilden, ausduennen, blaetter, istElement, istGruppe, kasten, kinder, kurve, massstab, matrix, matrixSetzen, schirm, vereinen, type Kasten, type Punkt } from './geometrie'
import { PT, SVG, XLINK, einlesen, hexfarbe, runden, schreiben, seiteLesen, seiteSetzen, stricherkennen, strichmuster, type Gelesen, type Seite, type Strich } from './svg'

export const WERKZEUGE = {
  auswahl: ['Auswählen', 'v'], rechteck: ['Rechteck', 'r'], ellipse: ['Ellipse', 'e'], linie: ['Linie', 'l'], pfeil: ['Pfeil', 'a'],
  vieleck: ['Linienzug', 'z'], stift: ['Freihand', 'f'], text: ['Text', 't'],
} as const
export type Werkzeug = keyof typeof WERKZEUGE
export type Pfeil = 'keiner' | 'ende' | 'anfang' | 'beide'
/** Maße in pt. `null` bei Farben heißt: keine. */
export type Stil = { fuellung: string | null; linie: string | null; breite: number; strich: Strich; deckkraft: number; pfeil: Pfeil; ecken: number; schrift: number; schriftart: string; text: string }
export type Stand = {
  werkzeug: Werkzeug; anzahl: number; stil: Stil; seite: Seite; prozent: number; inGruppe: boolean
  /** Welche Einstellungen für die Auswahl Sinn haben. */
  kann: { fuellung: boolean; pfeil: boolean; ecken: boolean; text: boolean; textinhalt: boolean; gruppe: boolean }
}
type Rueckrufe = {
  stand: (s: Stand) => void
  geaendert: (text: string) => void
  /** Bild neben der Zeichnung als data:-Adresse. */
  bild: (verweis: string) => Promise<string>
  rueckgaengig: () => void
  wiederholen: () => void
  textBearbeiten: () => void
}

const GRUND_STIL: Stil = { fuellung: null, linie: '#000000', breite: 1, strich: 'durch', deckkraft: 1, pfeil: 'keiner', ecken: 0, schrift: 11, schriftart: 'Arial, Helvetica, sans-serif', text: 'Text' }
const OFFEN = new Set(['line', 'polyline', 'path'])
const EBENE = 'http://www.inkscape.org/namespaces/inkscape'
const GRIFFE = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]
const MASSE = ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'points']
let zwischenablage = ''

type Zug = { beiZug: (e: PointerEvent) => void; beiEnde?: (e: PointerEvent) => void; abbruch?: () => void }

export class Zeichenflaeche {
  private wirt = document.createElement('div')
  private papier = document.createElement('div')
  private wurzel: ShadowRoot
  private ueber = document.createElementNS(SVG, 'svg')
  private gelesen: Gelesen | null = null
  private svg!: SVGSVGElement
  private text = ''
  private lage = { x: 0, y: 0, zoom: 0 }
  private werkzeug: Werkzeug = 'auswahl'
  private auswahl: SVGGraphicsElement[] = []
  /** Gruppe, in die per Doppelklick hineingegangen wurde. */
  private drin: SVGGraphicsElement | null = null
  private zug: Zug | null = null
  private linienzug: { e: SVGElement; punkte: Punkt[] } | null = null
  private leertaste = false
  private stil = { ...GRUND_STIL }
  private bilder = new Map<Element, string>()
  private bildspeicher = new Map<string, string>()
  private groesse: ResizeObserver
  private ende = new AbortController()

  constructor(private halter: HTMLElement, private rueck: Rueckrufe) {
    this.papier.className = 'papier'
    this.wirt.className = 'wirt'
    this.ueber.setAttribute('class', 'griffe')
    this.wurzel = this.wirt.attachShadow({ mode: 'open' })
    halter.replaceChildren(this.papier, this.wirt, this.ueber)
    const signal = this.ende.signal
    halter.addEventListener('pointerdown', (e) => this.runter(e), { signal })
    halter.addEventListener('pointermove', (e) => (this.zug ? this.zug.beiZug(e) : this.schweben(e)), { signal })
    const hoch = (e: PointerEvent) => {
      const z = this.zug
      this.zug = null
      if (e.type === 'pointercancel') z?.abbruch?.()
      else z?.beiEnde?.(e)
    }
    halter.addEventListener('pointerup', hoch, { signal })
    halter.addEventListener('pointercancel', hoch, { signal })
    halter.addEventListener('dblclick', (e) => this.doppelklick(e), { signal })
    // Links in der Zeichnung würden Texwell wegnavigieren.
    halter.addEventListener('click', (e) => e.preventDefault(), { signal, capture: true })
    halter.addEventListener('wheel', (e) => {
      e.preventDefault()
      const r = halter.getBoundingClientRect()
      if (e.ctrlKey) this.zoomen(e.deltaY < 0 ? 1.15 : 1 / 1.15, { x: e.clientX - r.left, y: e.clientY - r.top })
      else this.schieben(e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY)
    }, { signal, passive: false })
    this.groesse = new ResizeObserver(() => {
      if (!halter.clientWidth || !this.gelesen) return
      if (!this.lage.zoom) this.einpassen()
      else this.griffe()
    })
    this.groesse.observe(halter)
  }

  schliessen() {
    this.ende.abort()
    this.groesse.disconnect()
  }

  // ---- Laden und schreiben ----

  /** Übernimmt den Text der Datei. Auswahl und Ansicht bleiben, soweit es geht. */
  laden(text: string) {
    if (this.gelesen && text === this.text) return
    const g = einlesen(text)
    const stelle = (e: Element): number[] => (e === this.svg || !e.parentElement ? [] : [...stelle(e.parentElement), [...e.parentElement.children].indexOf(e)])
    const finden = (weg: number[]) => weg.reduce<Element | undefined>((e, n) => e?.children[n], this.svg) as SVGGraphicsElement | undefined
    const gemerkt = this.auswahl.map(stelle), drin = this.drin && stelle(this.drin)
    this.zug = this.linienzug = null
    this.text = text
    this.svg = document.importNode(g.svg, true)
    this.gelesen = { ...g, svg: this.svg }
    const s = seiteLesen(this.svg)
    if (!this.svg.hasAttribute('viewBox')) this.svg.setAttribute('viewBox', `0 0 ${s.b} ${s.h}`)
    const stil = document.createElement('style')
    stil.textContent = ':host > svg { position: absolute !important; left: var(--x) !important; top: var(--y) !important; width: var(--b) !important; height: var(--h) !important; max-width: none !important; margin: 0 !important; transform: none !important; overflow: visible !important; }'
    this.wurzel.replaceChildren(stil, this.svg)
    this.bilderLaden()
    const passt = (e: Element | undefined): e is SVGGraphicsElement => !!e && e !== this.svg && istElement(e)
    this.auswahl = gemerkt.map(finden).filter(passt)
    const d = drin && finden(drin)
    this.drin = passt(d ?? undefined) && istGruppe(d!) ? d! : null
    if (this.halter.clientWidth && !this.lage.zoom) this.einpassen()
    else this.anordnen()
  }

  private bilderLaden() {
    this.bilder.clear()
    for (const b of this.svg.querySelectorAll('image')) {
      const original = b.getAttribute('href') ?? b.getAttributeNS(XLINK, 'href') ?? ''
      if (!original || /^(data:|#|[a-z][a-z\d+.-]+:)/i.test(original)) continue
      const zeigen = (adresse: string) => {
        b.setAttribute('href', adresse)
        this.bilder.set(b, original)
      }
      const da = this.bildspeicher.get(original)
      if (da) zeigen(da)
      else void this.rueck.bild(original).then((adresse) => { this.bildspeicher.set(original, adresse); zeigen(adresse) }, () => {})
    }
  }

  /** Nach jeder abgeschlossenen Änderung. */
  private fertig() {
    const kopie = this.svg.cloneNode(true) as SVGSVGElement
    const vorher = this.svg.querySelectorAll('image'), nachher = kopie.querySelectorAll('image')
    vorher.forEach((b, i) => {
      const original = this.bilder.get(b)
      if (original === undefined) return
      if (nachher[i].hasAttributeNS(XLINK, 'href')) { nachher[i].removeAttribute('href'); nachher[i].setAttributeNS(XLINK, 'xlink:href', original) } else nachher[i].setAttribute('href', original)
    })
    this.text = schreiben(this.gelesen!, kopie)
    this.rueck.geaendert(this.text)
    this.anordnen()
  }

  /** Für das PDF: Größe in pt, Bilder eingebettet. */
  zumDrucken() {
    const s = seiteLesen(this.svg)
    const breite = s.breite / PT, hoehe = s.hoehe / PT
    const kopie = this.svg.cloneNode(true) as SVGSVGElement
    kopie.setAttribute('width', `${breite}pt`)
    kopie.setAttribute('height', `${hoehe}pt`)
    kopie.style.overflow = 'hidden'
    return { svg: new XMLSerializer().serializeToString(kopie), breite, hoehe }
  }

  // ---- Ansicht ----

  private get jeEinheit() { return this.seite.breite / this.seite.b }
  get seite() { return seiteLesen(this.svg) }

  einpassen() {
    const { breite, hoehe } = this.seite, { clientWidth: b, clientHeight: h } = this.halter
    const px = 96 / 25.4
    const zoom = Math.min(20, Math.max(0.05, Math.min((b - 60) / (breite * px), (h - 60) / (hoehe * px))))
    this.lage = { zoom, x: (b - breite * px * zoom) / 2, y: (h - hoehe * px * zoom) / 2 }
    this.anordnen()
  }

  zoomen(faktor: number, um: Punkt = { x: this.halter.clientWidth / 2, y: this.halter.clientHeight / 2 }) {
    const { x, y, zoom } = this.lage
    const neu = Math.min(64, Math.max(0.02, zoom * faktor)), f = neu / zoom
    this.lage = { zoom: neu, x: um.x - (um.x - x) * f, y: um.y - (um.y - y) * f }
    this.anordnen()
  }

  private schieben(dx: number, dy: number) {
    this.lage.x += dx
    this.lage.y += dy
    this.anordnen()
  }

  private anordnen() {
    const { breite, hoehe } = this.seite, { x, y, zoom } = this.lage
    const f = (96 / 25.4) * zoom
    const werte = { '--x': `${x}px`, '--y': `${y}px`, '--b': `${breite * f}px`, '--h': `${hoehe * f}px` }
    for (const [n, w] of Object.entries(werte)) this.halter.style.setProperty(n, w)
    this.griffe()
    this.melden()
  }

  /** Rahmen und Griffe um die Auswahl. */
  private griffe(auswahlrahmen?: Kasten) {
    const r = this.halter.getBoundingClientRect()
    const teile: SVGElement[] = []
    const dazu = (name: string, attribute: Record<string, string | number>) => {
      const e = document.createElementNS(SVG, name) as SVGElement
      for (const [n, w] of Object.entries(attribute)) e.setAttribute(n, String(w))
      teile.push(e)
    }
    const rahmen = (k: Kasten, klasse: string) => dazu('rect', { class: klasse, x: k.l - r.left, y: k.o - r.top, width: Math.max(0, k.r - k.l), height: Math.max(0, k.u - k.o) })
    if (this.drin) { const k = kasten(this.drin); if (k) rahmen(k, 'gruppe') }
    const k = vereinen(this.auswahl.map(kasten))
    if (this.auswahl.length > 1 && this.auswahl.length < 200) for (const e of this.auswahl) { const einzeln = kasten(e); if (einzeln) rahmen(einzeln, 'einzeln') }
    if (k && this.werkzeug === 'auswahl') {
      const linie = this.eineLinie()
      if (linie) {
        const m = schirm(linie)
        for (const n of [1, 2]) {
          const p = m.transformPoint({ x: linie[`x${n}` as 'x1'].baseVal.value, y: linie[`y${n}` as 'y1'].baseVal.value })
          dazu('circle', { class: 'griff', 'data-griff': `punkt${n}`, cx: p.x - r.left, cy: p.y - r.top, r: 5 })
        }
      } else {
        rahmen(k, 'rahmen')
        const oben = (k.l + k.r) / 2 - r.left
        dazu('line', { class: 'rahmen', x1: oben, x2: oben, y1: k.o - r.top, y2: k.o - r.top - 20 })
        dazu('circle', { class: 'griff drehen', 'data-griff': 'drehen', cx: oben, cy: k.o - r.top - 24, r: 5 })
        GRIFFE.forEach(([fx, fy], i) => {
          // An sehr schmalen Seiten lägen drei Griffe übereinander.
          if ((fx === 0.5 && k.r - k.l < 24) || (fy === 0.5 && k.u - k.o < 24)) return
          dazu('rect', { class: `griff g${i % 4}`, 'data-griff': i, x: k.l + (k.r - k.l) * fx - r.left - 4.5, y: k.o + (k.u - k.o) * fy - r.top - 4.5, width: 9, height: 9, rx: 2 })
        })
      }
    } else if (k) rahmen(k, 'rahmen')
    if (auswahlrahmen) rahmen(auswahlrahmen, 'fang')
    this.ueber.replaceChildren(...teile)
  }

  private eineLinie() {
    const e = this.auswahl[0]
    return this.auswahl.length === 1 && e.localName === 'line' ? (e as unknown as SVGLineElement) : null
  }

  // ---- Auswahl ----

  /** Ebenen und die einzige Gruppe eines Bildes stehen beim Anklicken nicht im Weg. */
  private durchlaessig(e: Element) {
    if (e.localName !== 'g') return false
    return e.getAttributeNS(EBENE, 'groupmode') === 'layer' || (kinder(e.parentElement!).length === 1 && kinder(e).length > 1)
  }

  private objekte(in_: Element = this.drin ?? this.svg): SVGGraphicsElement[] {
    return kinder(in_).flatMap((e) => (this.durchlaessig(e) ? this.objekte(e) : [e]))
  }

  private treffer(e: { clientX: number; clientY: number }, tief = false): SVGGraphicsElement | null {
    // Dünne Linien trifft man selten genau.
    for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [4, 4], [-4, -4], [4, -4], [-4, 4]]) {
      let t: Element | null = this.wurzel.elementFromPoint(e.clientX + dx, e.clientY + dy)
      if (!t || !this.svg.contains(t) || t === this.svg) continue
      const weg: Element[] = []
      for (; t && t !== this.svg; t = t.parentElement) weg.unshift(t)
      const start = this.drin ? weg.indexOf(this.drin) + 1 : 0
      if (this.drin && !start) return null
      let i = start
      while (i < weg.length - 1 && (tief ? istGruppe(weg[i]) : this.durchlaessig(weg[i]))) i++
      const o = weg[i]
      if (o && istElement(o)) return o
    }
    return null
  }

  private waehlen(liste: SVGGraphicsElement[]) {
    this.auswahl = liste
    this.griffe()
    this.melden()
  }

  allesWaehlen() { this.waehlen(this.objekte()) }

  werkzeugWaehlen(w: Werkzeug) {
    this.linienzugEnden()
    this.werkzeug = w
    this.halter.dataset.werkzeug = w
    if (w !== 'auswahl') this.auswahl = []
    this.griffe()
    this.melden()
  }

  // ---- Maus ----

  private punkt(e: { clientX: number; clientY: number }, m = schirm(this.ziel)): Punkt {
    return m.inverse().transformPoint({ x: e.clientX, y: e.clientY })
  }
  /** Wohin neue Elemente kommen. */
  private get ziel(): SVGGraphicsElement { return this.drin ?? this.svg }

  private runter(e: PointerEvent) {
    this.halter.focus({ preventScroll: true })
    if (!this.gelesen || this.zug) return
    if (e.button === 1 || (e.button === 0 && this.leertaste)) {
      e.preventDefault()
      let { clientX: x, clientY: y } = e
      this.zug = { beiZug: (n) => { this.schieben(n.clientX - x, n.clientY - y); x = n.clientX; y = n.clientY } }
    } else if (e.button === 0) {
      const griff = (e.target as Element).getAttribute?.('data-griff')
      if (griff) this.griffZiehen(griff, e)
      else if (this.werkzeug === 'auswahl') this.auswaehlen(e)
      else if (this.werkzeug === 'vieleck') this.linienzugKlick(e)
      else if (this.werkzeug === 'text') this.textSetzen(e)
      else this.formZiehen(e)
    }
    if (this.zug) this.halter.setPointerCapture(e.pointerId)
  }

  private auswaehlen(e: PointerEvent) {
    const o = this.treffer(e, e.ctrlKey)
    const anfang = { x: e.clientX, y: e.clientY }
    if (!o) {
      const vorher = e.shiftKey ? this.auswahl : []
      if (!e.shiftKey) this.waehlen([])
      const rahmen = (n: PointerEvent): Kasten => ({ l: Math.min(anfang.x, n.clientX), r: Math.max(anfang.x, n.clientX), o: Math.min(anfang.y, n.clientY), u: Math.max(anfang.y, n.clientY) })
      this.zug = {
        beiZug: (n) => this.griffe(rahmen(n)),
        beiEnde: (n) => {
          const f = rahmen(n)
          if (f.r - f.l < 3 && f.u - f.o < 3) {
            // Ein Klick ins Leere verlässt die Gruppe.
            if (!e.shiftKey) this.drin = null
            return this.waehlen(vorher)
          }
          const neu = this.objekte().filter((x) => { const k = kasten(x); return k && k.l >= f.l && k.r <= f.r && k.o >= f.o && k.u <= f.u })
          this.waehlen([...new Set([...vorher, ...neu])])
        },
      }
      return
    }
    const war = this.auswahl.includes(o)
    if (e.shiftKey) this.waehlen(war ? this.auswahl.filter((x) => x !== o) : [...this.auswahl, o])
    else if (!war) this.waehlen([o])
    if (!this.auswahl.length) return
    let bewegt = false
    this.zug = this.umformen((n) => {
      let dx = n.clientX - anfang.x, dy = n.clientY - anfang.y
      if (!bewegt && Math.hypot(dx, dy) < 3) return null
      bewegt = true
      if (n.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      return new DOMMatrix().translate(dx, dy)
    })
  }

  /** Bewegt, streckt oder dreht die Auswahl. `s` ist die Änderung auf dem Bildschirm. */
  private umformen(s: (e: PointerEvent) => DOMMatrix | null): Zug {
    const start = this.auswahl.map((e) => ({ e, vorlage: e.cloneNode(false) as SVGElement, m: matrix(e), eltern: schirm(e.parentElement as unknown as SVGGraphicsElement) }))
    let geaendert = false
    const anwenden = (z: DOMMatrix) => {
      for (const { e, vorlage, m, eltern } of start) {
        const neu = eltern.inverse().multiply(z).multiply(eltern).multiply(m)
        if (einbacken(e, vorlage, m, neu)) continue
        // Der vorige Schritt kann die Maße schon geändert haben.
        for (const n of MASSE) if (vorlage.hasAttribute(n)) e.setAttribute(n, vorlage.getAttribute(n)!)
        matrixSetzen(e, neu)
      }
    }
    return {
      beiZug: (e) => {
        const z = s(e)
        if (!z) return
        geaendert = true
        anwenden(z)
        this.griffe()
      },
      beiEnde: () => geaendert && this.fertig(),
      abbruch: () => { anwenden(new DOMMatrix()); this.griffe() },
    }
  }

  private griffZiehen(griff: string, e: PointerEvent) {
    if (griff.startsWith('punkt')) {
      const linie = this.eineLinie()!, n = griff.slice(5), m = schirm(linie)
      const fest = { x: Number(linie.getAttribute(n === '1' ? 'x2' : 'x1')), y: Number(linie.getAttribute(n === '1' ? 'y2' : 'y1')) }
      this.zug = {
        beiZug: (p) => {
          const q = gerade(fest, this.punkt(p, m), p.shiftKey)
          setzen(linie, { [`x${n}`]: q.x, [`y${n}`]: q.y })
          this.griffe()
        },
        beiEnde: () => this.fertig(),
      }
      return
    }
    const k = vereinen(this.auswahl.map(kasten))
    if (!k) return
    const mitte = { x: (k.l + k.r) / 2, y: (k.o + k.u) / 2 }
    if (griff === 'drehen') {
      const winkel = (p: PointerEvent) => (Math.atan2(p.clientY - mitte.y, p.clientX - mitte.x) * 180) / Math.PI
      const anfang = winkel(e)
      this.zug = this.umformen((p) => {
        const w = winkel(p) - anfang
        return new DOMMatrix().translate(mitte.x, mitte.y).rotate(p.shiftKey ? Math.round(w / 15) * 15 : w).translate(-mitte.x, -mitte.y)
      })
      return
    }
    const [fx, fy] = GRIFFE[Number(griff)]
    const fest = { x: fx === 0 ? k.r : fx === 1 ? k.l : mitte.x, y: fy === 0 ? k.u : fy === 1 ? k.o : mitte.y }
    const b = k.r - k.l, h = k.u - k.o
    const ecke = fx !== 0.5 && fy !== 0.5
    // Text und Bilder verzerrt fast niemand mit Absicht.
    const gleich = this.auswahl.every((x) => blaetter(x).every((t) => ['text', 'image', 'use'].includes(t.localName)))
    this.zug = this.umformen((p) => {
      let sx = fx === 0.5 || !b ? 1 : 1 + ((p.clientX - e.clientX) * (fx === 0 ? -1 : 1)) / b
      let sy = fy === 0.5 || !h ? 1 : 1 + ((p.clientY - e.clientY) * (fy === 0 ? -1 : 1)) / h
      if (ecke && p.shiftKey !== gleich) sx = sy = Math.max(sx, sy)
      const kleinst = (s: number) => (Math.abs(s) < 0.01 ? 0.01 : s)
      return new DOMMatrix().translate(fest.x, fest.y).scale(kleinst(sx), kleinst(sy)).translate(-fest.x, -fest.y)
    })
  }

  // ---- Neue Formen ----

  private get pt() { return PT / this.jeEinheit / massstab(schirm(this.svg).inverse().multiply(schirm(this.ziel))) }

  private neu(name: string, text = false) {
    const e = document.createElementNS(SVG, name) as SVGGraphicsElement
    const { stil, pt } = this
    if (text) setzen(e, { fill: stil.linie ?? '#000000', 'font-family': stil.schriftart, 'font-size': runden(stil.schrift * pt) })
    else {
      const w = runden(stil.breite * pt)
      setzen(e, { fill: (!OFFEN.has(name) && stil.fuellung) || 'none', stroke: stil.linie ?? (OFFEN.has(name) || !stil.fuellung ? '#000000' : 'none'), 'stroke-width': w })
      if (name === 'path' || name === 'polyline') setzen(e, { 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })
      if (stil.strich !== 'durch') setzen(e, { 'stroke-dasharray': strichmuster(stil.strich, w) })
      if (stil.strich === 'gepunktet') setzen(e, { 'stroke-linecap': 'round' })
    }
    if (stil.deckkraft < 1) setzen(e, { opacity: stil.deckkraft })
    this.ziel.append(e, '\n')
    return e
  }

  private fertigGezeichnet(e: SVGGraphicsElement) {
    if (this.werkzeug !== 'stift') this.werkzeugWaehlen('auswahl')
    this.auswahl = this.werkzeug === 'stift' ? [] : [e]
    this.fertig()
  }

  private formZiehen(ereignis: PointerEvent) {
    const art = this.werkzeug, m = schirm(this.ziel), a = this.punkt(ereignis, m)
    const e = this.neu({ rechteck: 'rect', ellipse: 'ellipse', stift: 'path' }[art as string] ?? 'line')
    if (art === 'rechteck' && this.stil.ecken) setzen(e, { rx: runden(this.stil.ecken * this.pt) })
    if (art === 'pfeil') pfeilSetzen(this.svg, e, this.stil.pfeil === 'beide' ? 'beide' : 'ende')
    const punkte = [a]
    let gross = false
    const weg = () => { if (e.nextSibling?.nodeType === 3) e.nextSibling.remove(); e.remove() }
    this.zug = {
      beiZug: (n) => {
        const p = this.punkt(n, m)
        gross ||= Math.hypot(n.clientX - ereignis.clientX, n.clientY - ereignis.clientY) > 3
        if (art === 'stift') {
          punkte.push(p)
          e.setAttribute('d', `M${punkte.map((q) => `${runden(q.x, 3)} ${runden(q.y, 3)}`).join('L')}`)
        } else if (art === 'rechteck' || art === 'ellipse') {
          let b = p.x - a.x, h = p.y - a.y
          if (n.shiftKey) { const s = Math.max(Math.abs(b), Math.abs(h)); b = Math.sign(b || 1) * s; h = Math.sign(h || 1) * s }
          const x = Math.min(a.x, a.x + b), y = Math.min(a.y, a.y + h)
          b = Math.abs(b); h = Math.abs(h)
          setzen(e, art === 'rechteck' ? { x, y, width: b, height: h } : { cx: x + b / 2, cy: y + h / 2, rx: b / 2, ry: h / 2 })
        } else {
          const q = gerade(a, p, n.shiftKey)
          setzen(e, { x1: a.x, y1: a.y, x2: q.x, y2: q.y })
        }
      },
      beiEnde: () => {
        if (!gross) return weg()
        if (art === 'stift') e.setAttribute('d', kurve(ausduennen(punkte, 1.2 / massstab(m))))
        this.fertigGezeichnet(e)
      },
      abbruch: weg,
    }
  }

  private textSetzen(e: PointerEvent) {
    e.preventDefault()
    const p = this.punkt(e), t = this.neu('text', true)
    setzen(t, { x: p.x, y: p.y })
    t.textContent = 'Text'
    this.fertigGezeichnet(t)
    this.rueck.textBearbeiten()
  }

  private linienzugKlick(e: PointerEvent) {
    const p = this.punkt(e)
    if (!this.linienzug) this.linienzug = { e: this.neu('polyline'), punkte: [p] }
    else {
      const { punkte } = this.linienzug, erster = schirm(this.ziel).transformPoint(punkte[0])
      if (punkte.length > 2 && Math.hypot(erster.x - e.clientX, erster.y - e.clientY) < 9) return this.linienzugEnden(true)
      const letzter = punkte[punkte.length - 1]
      punkte.push(gerade(letzter, p, e.shiftKey))
    }
    this.linienzugZeigen()
  }

  private linienzugZeigen(bis?: Punkt) {
    const { e, punkte } = this.linienzug!
    e.setAttribute('points', punkteText(bis ? [...punkte, bis] : punkte))
  }

  /** `zu`: Der letzte Klick lag auf dem Anfang, also entsteht eine geschlossene Form. */
  private linienzugEnden(zu = false, verwerfen = false) {
    const l = this.linienzug
    if (!l) return
    this.linienzug = null
    // Ein Doppelklick zum Beenden setzt zwei Punkte auf dieselbe Stelle.
    const punkte = l.punkte.filter((p, i, alle) => !i || Math.hypot(p.x - alle[i - 1].x, p.y - alle[i - 1].y) > 1e-6)
    l.e.remove()
    if (verwerfen || punkte.length < 2) return
    const e = this.neu(zu ? 'polygon' : 'polyline')
    if (zu) setzen(e, { 'stroke-linejoin': 'round' })
    e.setAttribute('points', punkteText(punkte))
    this.werkzeug = 'auswahl'
    this.halter.dataset.werkzeug = 'auswahl'
    this.auswahl = [e]
    this.fertig()
  }

  private schweben(e: PointerEvent) {
    if (!this.linienzug) return
    const { punkte } = this.linienzug
    this.linienzugZeigen(gerade(punkte[punkte.length - 1], this.punkt(e), e.shiftKey))
  }

  private doppelklick(e: MouseEvent) {
    if (this.linienzug) return this.linienzugEnden()
    if (this.werkzeug !== 'auswahl') return
    const o = this.treffer(e)
    if (!o) return
    if (istGruppe(o)) {
      this.drin = o
      const innen = this.treffer(e)
      this.waehlen(innen ? [innen] : [])
    } else if (o.localName === 'text') this.rueck.textBearbeiten()
  }

  // ---- Befehle ----

  loeschen() {
    if (!this.auswahl.length) return
    for (const e of this.auswahl) e.remove()
    this.auswahl = []
    this.fertig()
  }

  /** In der Reihenfolge, in der sie übereinander liegen. */
  private sortiert = () => [...this.auswahl].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))

  kopieren() {
    if (this.auswahl.length) zwischenablage = this.sortiert().map((e) => new XMLSerializer().serializeToString(e)).join('')
  }

  einfuegen(versatz = true) {
    if (!zwischenablage) return
    const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG}">${zwischenablage}</svg>`, 'image/svg+xml')
    const neue = kinder(doc.documentElement).map((e) => document.importNode(e, true))
    this.ziel.append(...neue.flatMap((e) => [e, '\n']))
    this.auswahl = neue
    if (versatz) for (const e of neue) {
      const v = 3 / this.jeEinheit
      matrixSetzen(e, new DOMMatrix().translate(v, v).multiply(matrix(e)))
    }
    this.fertig()
  }

  verdoppeln() {
    const vorher = zwischenablage
    if (!this.auswahl.length) return
    this.kopieren()
    this.einfuegen()
    zwischenablage = vorher
  }

  nachVorn() {
    for (const e of this.sortiert()) e.parentElement!.append(e)
    if (this.auswahl.length) this.fertig()
  }

  nachHinten() {
    // Vor <defs> und Ähnlichem macht es keinen Unterschied, aber die sollen vorn bleiben.
    for (const e of this.sortiert().reverse()) e.parentElement!.insertBefore(e, kinder(e.parentElement!).find((k) => k !== e) ?? null)
    if (this.auswahl.length) this.fertig()
  }

  gruppieren() {
    const liste = this.sortiert()
    if (liste.length < 2) return
    const g = document.createElementNS(SVG, 'g')
    const eltern = liste[liste.length - 1].parentElement as unknown as SVGGraphicsElement
    liste[liste.length - 1].after(g)
    const hinein = schirm(eltern).inverse()
    for (const e of liste) {
      const m = e.parentElement === (eltern as Element) ? null : hinein.multiply(schirm(e.parentElement as unknown as SVGGraphicsElement)).multiply(matrix(e))
      g.append(e)
      if (m) matrixSetzen(e, m)
    }
    this.auswahl = [g]
    this.fertig()
  }

  gruppeAufloesen() {
    const gruppen = this.auswahl.filter((e) => e.localName === 'g')
    if (!gruppen.length) return
    const frei: SVGGraphicsElement[] = this.auswahl.filter((e) => e.localName !== 'g')
    for (const g of gruppen) {
      const m = matrix(g), stil = getComputedStyle(g), deckkraft = Number(stil.opacity)
      for (const k of kinder(g)) {
        // Was die Gruppe vererbt hat, muss jetzt am Element stehen.
        for (const a of g.attributes) if (!/^(id|class|transform|style|opacity|clip-path|mask|filter)$|:/.test(a.name) && !k.hasAttribute(a.name)) k.setAttribute(a.name, a.value)
        for (const n of g.style) if (!/^(transform|opacity|clip-path|mask|filter)/.test(n) && !k.style.getPropertyValue(n) && !k.hasAttribute(n)) k.style.setProperty(n, g.style.getPropertyValue(n))
        const eigene = Number(getComputedStyle(k).opacity)
        matrixSetzen(k, m.multiply(matrix(k)))
        if (deckkraft < 1) k.style.setProperty('opacity', String(runden(eigene * deckkraft)))
        g.before(k)
        frei.push(k)
      }
      // Reste wie <defs> dürfen nicht verloren gehen.
      for (const rest of [...g.children]) this.svg.prepend(rest)
      if (this.drin === g) this.drin = null
      g.remove()
    }
    this.auswahl = frei
    this.fertig()
  }

  private verschieben(dx: number, dy: number) {
    if (!this.auswahl.length) return
    const f = massstab(schirm(this.svg)) / this.jeEinheit
    const z = this.umformen(() => new DOMMatrix().translate(dx * f, dy * f))
    z.beiZug(null as never)
    z.beiEnde!(null as never)
  }

  /** Macht die Seite genau so groß wie das, was darauf zu sehen ist. */
  anInhaltAnpassen(): boolean {
    const k = vereinen(kinder(this.svg).map(kasten))
    if (!k) return false
    const u = abbilden(schirm(this.svg).inverse(), k), je = this.jeEinheit
    const b = runden(u.r - u.l, 3), h = runden(u.u - u.o, 3)
    if (!(b > 0 && h > 0)) return false
    seiteSetzen(this.svg, { breite: runden(b * je, 3), hoehe: runden(h * je, 3), x: runden(u.l, 3), y: runden(u.o, 3), b, h })
    this.fertig()
    this.einpassen()
    return true
  }

  /** Neue Größe in mm. Der Inhalt behält Maße und Platz, links oben bleibt links oben. */
  seiteAendern(breite: number, hoehe: number) {
    const s = this.seite, je = this.jeEinheit
    if (!(breite > 0 && hoehe > 0) || breite > 5000 || hoehe > 5000 || (breite === s.breite && hoehe === s.hoehe)) return
    seiteSetzen(this.svg, { ...s, breite, hoehe, b: breite / je, h: hoehe / je })
    this.fertig()
    this.einpassen()
  }

  taste(e: KeyboardEvent): boolean {
    const t = e.key.toLowerCase()
    const strg = e.ctrlKey || e.metaKey
    if (e.type === 'keyup') { if (e.key === ' ') this.leertaste = false; delete this.halter.dataset.schieben; return false }
    if (strg) {
      const tun: Record<string, () => void> = {
        z: e.shiftKey ? this.rueck.wiederholen : this.rueck.rueckgaengig, y: this.rueck.wiederholen, a: () => this.allesWaehlen(), d: () => this.verdoppeln(), c: () => this.kopieren(),
        x: () => { this.kopieren(); this.loeschen() }, v: () => this.einfuegen(), g: () => (e.shiftKey ? this.gruppeAufloesen() : this.gruppieren()),
      }
      if (!(t in tun)) return false
      tun[t]()
      return true
    }
    if (e.altKey) return false
    const schritt = e.shiftKey ? 5 : 0.5
    const pfeile: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
    if (t in pfeile) this.verschieben(pfeile[t][0] * schritt, pfeile[t][1] * schritt)
    else if (t === 'delete' || t === 'backspace') this.loeschen()
    else if (t === 'escape') {
      if (this.zug) { this.zug.abbruch?.(); this.zug = null }
      else if (this.linienzug) this.linienzugEnden(false, true)
      else if (this.werkzeug !== 'auswahl') this.werkzeugWaehlen('auswahl')
      else if (this.auswahl.length) this.waehlen([])
      else { this.drin = null; this.waehlen([]) }
    } else if (t === 'enter' && this.linienzug) this.linienzugEnden()
    else if (t === 'home') this.nachVorn()
    else if (t === 'end') this.nachHinten()
    else if (t === ' ') { this.leertaste = true; this.halter.dataset.schieben = '' }
    else if (t === '+' || t === '-') this.zoomen(t === '+' ? 1.25 : 0.8)
    else {
      const w = (Object.keys(WERKZEUGE) as Werkzeug[]).find((n) => WERKZEUGE[n][1] === t)
      if (!w) return false
      this.werkzeugWaehlen(w)
    }
    return true
  }

  // ---- Einstellungen der Auswahl ----

  /** Größe einer Einheit des Elements in pt der fertigen Seite. */
  private ptJe(e: SVGGraphicsElement) {
    return (massstab(schirm(this.svg).inverse().multiply(schirm(e))) * this.jeEinheit) / PT || 1
  }

  private melden() {
    if (!this.gelesen) return
    const teile = this.auswahl.flatMap(blaetter)
    const formen = teile.filter((e) => e.localName !== 'image')
    const e = formen[0], texte = teile.filter((x) => x.localName === 'text')
    let stil = this.stil
    if (e) {
      const c = getComputedStyle(e), je = this.ptJe(e), w = parseFloat(c.strokeWidth) || 0
      const t = texte[0] && getComputedStyle(texte[0])
      const [an, aus] = [c.markerStart !== 'none', c.markerEnd !== 'none']
      stil = {
        fuellung: hexfarbe(c.fill), linie: hexfarbe(c.stroke), breite: runden(w * je, 2), strich: stricherkennen(c.strokeDasharray, w),
        deckkraft: Number(getComputedStyle(this.auswahl[0]).opacity), pfeil: an && aus ? 'beide' : an ? 'anfang' : aus ? 'ende' : 'keiner',
        ecken: runden((Number(e.getAttribute('rx')) || 0) * je, 2), schrift: t ? runden(parseFloat(t.fontSize) * this.ptJe(texte[0]), 1) : this.stil.schrift,
        schriftart: t ? t.fontFamily : this.stil.schriftart, text: texte[0]?.textContent ?? '',
      }
    }
    const nichts = !this.auswahl.length, w = this.werkzeug
    this.rueck.stand({
      werkzeug: w, anzahl: this.auswahl.length, stil, seite: this.seite, prozent: Math.round(this.lage.zoom * 100), inGruppe: !!this.drin,
      kann: {
        fuellung: nichts ? !['linie', 'pfeil', 'stift'].includes(w) : formen.some((x) => x.localName !== 'line'),
        pfeil: !nichts && formen.some((x) => OFFEN.has(x.localName)),
        ecken: nichts ? w === 'rechteck' : teile.some((x) => x.localName === 'rect'),
        text: nichts ? w === 'text' : texte.length > 0,
        textinhalt: this.auswahl.length === 1 && this.auswahl[0].localName === 'text' && this.auswahl[0].children.length <= 1,
        gruppe: this.auswahl.some((x) => x.localName === 'g'),
      },
    })
  }

  private uhr: ReturnType<typeof setTimeout> | undefined
  /** Ändert die Auswahl und gilt auch für die nächsten Formen. Regler melden viele Werte, gespeichert wird danach. */
  einstellen(w: Partial<Stil>) {
    const { text, deckkraft, ...rest } = w
    if (!this.auswahl.some((e) => blaetter(e).some((b) => b.localName === 'text')) || 'schrift' in w || 'schriftart' in w) this.stil = { ...this.stil, ...rest }
    if (!this.auswahl.length) {
      if (deckkraft !== undefined) this.stil = { ...this.stil, deckkraft }
      return this.melden()
    }
    if (deckkraft !== undefined) for (const e of this.auswahl) css(e, 'opacity', deckkraft < 1 ? String(runden(deckkraft, 2)) : null)
    for (const e of this.auswahl.flatMap(blaetter)) {
      const name = e.localName
      if (name === 'image') continue
      const c = getComputedStyle(e), je = this.ptJe(e)
      if (w.fuellung !== undefined && name !== 'line') {
        css(e, 'fill', w.fuellung ?? 'none')
        for (const t of e.querySelectorAll<SVGElement>('tspan')) { t.removeAttribute('fill'); t.style.removeProperty('fill') }
      }
      if (w.linie !== undefined) css(e, 'stroke', w.linie ?? 'none')
      if (w.breite !== undefined || w.strich !== undefined) {
        const alt = parseFloat(c.strokeWidth) || 0
        const breite = w.breite === undefined ? alt : w.breite / je
        const strich = w.strich ?? stricherkennen(c.strokeDasharray, alt)
        css(e, 'stroke-width', String(runden(breite)))
        css(e, 'stroke-dasharray', strichmuster(strich, breite))
        if (strich === 'gepunktet') css(e, 'stroke-linecap', 'round')
      }
      if (w.pfeil !== undefined && OFFEN.has(name)) pfeilSetzen(this.svg, e, w.pfeil)
      if (w.ecken !== undefined && name === 'rect') { e.removeAttribute('ry'); setzen(e, { rx: w.ecken / je }) }
      if (name === 'text') {
        const spannen = [...e.querySelectorAll<SVGElement>('tspan')]
        if (w.schrift) { css(e, 'font-size', `${runden(w.schrift / je)}px`); spannen.forEach((t) => { t.removeAttribute('font-size'); t.style.removeProperty('font-size') }) }
        if (w.schriftart) { css(e, 'font-family', w.schriftart); spannen.forEach((t) => { t.removeAttribute('font-family'); t.style.removeProperty('font-family') }) }
        if (text !== undefined) (e.children.length === 1 ? e.children[0] : e).textContent = text
      }
    }
    this.griffe()
    this.melden()
    clearTimeout(this.uhr)
    this.uhr = setTimeout(() => this.abschliessen(), 250)
  }

  /** Schreibt, was der letzte Regler noch zurückhält. */
  abschliessen() {
    if (this.uhr === undefined) return
    clearTimeout(this.uhr)
    this.uhr = undefined
    if (!this.ende.signal.aborted) this.fertig()
  }
}

// ---- Helfer ----

const setzen = (e: Element, werte: Record<string, string | number>) => {
  for (const [n, w] of Object.entries(werte)) e.setAttribute(n, typeof w === 'number' ? String(runden(w)) : w)
}
/** Als Stil und nicht als Attribut, damit es auch gegen Stile aus der Datei gewinnt. */
const css = (e: SVGElement, name: string, wert: string | null) => {
  if (wert === null) { e.style.removeProperty(name); e.removeAttribute(name); if (!e.getAttribute('style')) e.removeAttribute('style') } else { e.removeAttribute(name); e.style.setProperty(name, wert) }
}
const punkteText = (p: Punkt[]) => p.map((q) => `${runden(q.x, 3)},${runden(q.y, 3)}`).join(' ')

/** Mit Umschalt nur waagrecht, senkrecht oder im Vielfachen von 15°. */
function gerade(a: Punkt, b: Punkt, an: boolean): Punkt {
  if (!an) return b
  const l = Math.hypot(b.x - a.x, b.y - a.y), w = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 12)) * (Math.PI / 12)
  return { x: a.x + l * Math.cos(w), y: a.y + l * Math.sin(w) }
}

function pfeilSetzen(svg: SVGSVGElement, e: SVGElement, art: Pfeil) {
  if (art !== 'keiner' && !svg.querySelector('#texwell-pfeil')) {
    let defs = [...svg.children].find((k) => k.localName === 'defs')
    if (!defs) svg.prepend((defs = document.createElementNS(SVG, 'defs')))
    const m = document.createElementNS(SVG, 'marker')
    setzen(m, { id: 'texwell-pfeil', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' })
    const p = document.createElementNS(SVG, 'path')
    setzen(p, { d: 'M0 1L10 5L0 9Z', fill: 'context-stroke' })
    m.append(p)
    defs.append(m)
  }
  css(e, 'marker-end', art === 'ende' || art === 'beide' ? 'url(#texwell-pfeil)' : null)
  css(e, 'marker-start', art === 'anfang' || art === 'beide' ? 'url(#texwell-pfeil)' : null)
}

/** Schreibt die neue Lage direkt in die Maße einfacher Formen. So bleibt die Linienbreite beim Strecken gleich. */
function einbacken(e: SVGElement, vorlage: SVGElement, alt: DOMMatrix, m: DOMMatrix): boolean {
  if (alt.a !== 1 || alt.b || alt.c || alt.d !== 1 || (e.hasAttribute('clip-path') || e.hasAttribute('mask') || /url\((?!["']?#texwell-pfeil)/.test(e.outerHTML))) return false
  const zahl = (n: string) => vorlage.getAttribute(n) === null ? 0 : Number(vorlage.getAttribute(n))
  const punkt = (x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f })
  const gedreht = Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9
  const art = e.localName
  const namen = { rect: ['x', 'y', 'width', 'height'], ellipse: ['cx', 'cy', 'rx', 'ry'], circle: ['cx', 'cy', 'r'], line: ['x1', 'y1', 'x2', 'y2'] }[art as string]
  if (namen?.some((n) => Number.isNaN(zahl(n)))) return false // Einheiten oder Prozent
  if (art === 'line') {
    const a = punkt(zahl('x1'), zahl('y1')), b = punkt(zahl('x2'), zahl('y2'))
    setzen(e, { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
  } else if (art === 'polyline' || art === 'polygon') {
    const z = (vorlage.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number)
    if (z.length % 2 || z.some(Number.isNaN)) return false
    e.setAttribute('points', punkteText(Array.from({ length: z.length / 2 }, (_, i) => punkt(z[2 * i], z[2 * i + 1]))))
  } else if (gedreht) return false
  else if (art === 'rect') {
    const a = punkt(zahl('x'), zahl('y')), b = punkt(zahl('x') + zahl('width'), zahl('y') + zahl('height'))
    setzen(e, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) })
  } else if (art === 'ellipse' || (art === 'circle' && Math.abs(Math.abs(m.a) - Math.abs(m.d)) < 1e-9)) {
    const c = punkt(zahl('cx'), zahl('cy'))
    setzen(e, art === 'circle' ? { cx: c.x, cy: c.y, r: zahl('r') * Math.abs(m.a) } : { cx: c.x, cy: c.y, rx: zahl('rx') * Math.abs(m.a), ry: zahl('ry') * Math.abs(m.d) })
  } else return false
  matrixSetzen(e, new DOMMatrix())
  return true
}
