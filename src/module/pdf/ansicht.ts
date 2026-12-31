// Zeigt ein PDF mit PDF.js. Ein neues PDF entsteht unsichtbar über dem alten und löst es erst
// ab, wenn es gezeichnet ist. So flackert nichts, und Scrollposition und Zoom bleiben.
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import type { Stelle } from '../../gemeinsam/rust'

export const pdfBibliothek = () => (bibliothek ??= (async () => {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  // Der Betrachter erwartet PDF.js als globale Bibliothek, also erst danach laden.
  const betrachter = await import('pdfjs-dist/web/pdf_viewer.mjs')
  const ort = new URL('/pdfjs/', location.href).href
  const beilagen = { cMapUrl: `${ort}cmaps/`, standardFontDataUrl: `${ort}standard_fonts/`, wasmUrl: `${ort}wasm/`, iccUrl: `${ort}iccs/` }
  return { pdfjs, betrachter, beilagen }
})())
let bibliothek: Promise<{ pdfjs: typeof import('pdfjs-dist'); betrachter: typeof import('pdfjs-dist/web/pdf_viewer.mjs'); beilagen: Record<'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl' | 'iccUrl', string> }> | undefined

type Betrachter = InstanceType<typeof import('pdfjs-dist/web/pdf_viewer.mjs')['PDFViewer']>
/** Stand der Suche: der wievielte Treffer von wie vielen. */
export type Fund = { nr: number; gesamt: number; sucht: boolean }
export const KEIN_FUND: Fund = { nr: 0, gesamt: 0, sucht: false }
/** Wo gelesen wird, unabhängig von der Größe des Fensters: Seite und wie weit darin, als Teil ihrer Höhe und Breite. */
export type Ort = { zoom: string; seite: number; oben: number; links: number }
type Blatt = { finder: object; bus: InstanceType<typeof import('pdfjs-dist/web/pdf_viewer.mjs')['EventBus']>; huelle: HTMLDivElement; viewer: Betrachter; aufgabe: PDFDocumentLoadingTask; ende: AbortController }
type Rueckrufe = { stand: (s: { seite: number; seiten: number; prozent: number }) => void; doppelklick: (seite: number, x: number, y: number) => void; fund?: (f: Fund) => void; ort?: () => void }

const BREITE = 'page-width'

export class Ansicht {
  private blatt: Blatt | null = null
  private nr = 0
  private zoom = BREITE
  private wartend: Uint8Array | null = null
  private groesse: ResizeObserver
  private weg = false
  private gesucht = ''

  private dichte = devicePixelRatio
  /** Bei anderer Größe der Oberfläche die Seiten neu zeichnen, sonst werden sie unscharf. */
  private schaerfen = () => {
    if (this.dichte === devicePixelRatio) return
    this.dichte = devicePixelRatio
    this.blatt?.viewer.refresh()
  }

  /** `start`: Dort beginnt das erste PDF, statt ganz oben. */
  constructor(private halter: HTMLElement, private rueck: Rueckrufe, private start: Ort | null = null) {
    if (start) this.zoom = start.zoom
    addEventListener('resize', this.schaerfen)
    this.groesse = new ResizeObserver(() => {
      if (!halter.clientWidth) return
      if (this.wartend) return void this.zeigen(this.wartend).catch(console.error)
      if (this.blatt && this.zoom === BREITE) this.blatt.viewer.currentScaleValue = BREITE
      this.melden()
    })
    this.groesse.observe(halter)
  }

  async zeigen(daten: Uint8Array) {
    const nr = ++this.nr
    // In einem eingeklappten Slot lässt sich nichts ausmessen. Dann später.
    this.wartend = this.halter.clientWidth ? null : daten
    if (this.wartend) return
    if (!daten.length) return this.leeren()
    const { pdfjs, betrachter, beilagen } = await pdfBibliothek()
    if (nr !== this.nr || this.weg) return
    const aufgabe = pdfjs.getDocument({ data: daten, ...beilagen })
    const ende = new AbortController()
    const huelle = document.createElement('div')
    huelle.className = 'pdf-huelle'
    huelle.tabIndex = -1 // damit Strg+F nach einem Klick ins PDF hier ankommt
    huelle.style.visibility = 'hidden'
    huelle.append(Object.assign(document.createElement('div'), { className: 'pdfViewer' }))
    const verwerfen = () => {
      ende.abort()
      huelle.remove()
      void aufgabe.destroy()
    }
    try {
      const dokument = await aufgabe.promise
      if (nr !== this.nr || this.weg) return verwerfen()
      this.halter.append(huelle)
      const eventBus = new betrachter.EventBus()
      const linkService = new betrachter.PDFLinkService({ eventBus })
      // Links ins Internet würden Texwell selbst wegnavigieren.
      linkService.externalLinkEnabled = false
      const findController = new betrachter.PDFFindController({ eventBus, linkService, updateMatchesCountOnProgress: true })
      const viewer = new betrachter.PDFViewer({ container: huelle, eventBus, linkService, findController, abortSignal: ende.signal, removePageBorders: true } as ConstructorParameters<typeof betrachter.PDFViewer>[0])
      linkService.setViewer(viewer)
      const blatt: Blatt = { finder: findController, bus: eventBus, huelle, viewer, aufgabe, ende }
      const bereit = new Promise<void>((ok) => {
        eventBus.on('pagesinit', () => {
          viewer.currentScaleValue = this.zoom
          const alt = this.blatt?.huelle
          if (alt) {
            huelle.scrollTop = alt.scrollTop
            huelle.scrollLeft = alt.scrollLeft
          } else this.zumOrt(huelle)
        })
        eventBus.on('pagerendered', () => ok())
        setTimeout(ok, 4000)
      })
      eventBus.on('pagechanging', () => this.melden())
      eventBus.on('scalechanging', () => this.melden())
      eventBus.on('updateviewarea', () => this.blatt === blatt && this.rueck.ort?.())
      const fund = (e: { matchesCount?: { current: number; total: number }; state?: number }) => this.blatt === blatt && this.rueck.fund?.({ nr: e.matchesCount?.current ?? 0, gesamt: e.matchesCount?.total ?? 0, sucht: e.state === betrachter.FindState.PENDING })
      eventBus.on('updatefindmatchescount', fund)
      eventBus.on('updatefindcontrolstate', fund)
      viewer.setDocument(dokument)
      linkService.setDocument(dokument, null)
      await bereit
      if (nr !== this.nr || this.weg) return verwerfen()
      // Wer während des Ladens weitergescrollt hat, bleibt dort.
      const alt = this.blatt
      if (alt) {
        huelle.scrollTop = alt.huelle.scrollTop
        huelle.scrollLeft = alt.huelle.scrollLeft
      } else this.zumOrt(huelle)
      this.start = null
      huelle.style.visibility = ''
      this.blatt = blatt
      if (alt) this.entsorgen(alt)
      if (this.gesucht) {
        // Markierungen ins neue PDF übernehmen, aber dort bleiben, wo der Nutzer gerade liest.
        Object.assign(findController, { scrollMatchIntoView: () => {} })
        this.finden()
      }
      huelle.addEventListener('dblclick', (e) => this.doppelklick(e))
      huelle.addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return
        e.preventDefault()
        this.zoomen(e.deltaY < 0 ? 1.1 : 1 / 1.1, e)
      }, { passive: false })
      this.melden()
    } catch (e) {
      verwerfen()
      if (nr === this.nr && !this.weg) throw e
    }
  }

  ort(): Ort | null {
    const h = this.blatt?.huelle
    if (!h?.clientHeight) return this.start
    const seite = [...h.querySelectorAll<HTMLElement>('.page')].find((s) => s.offsetTop + s.offsetHeight > h.scrollTop)
    return seite ? { zoom: this.zoom, seite: Number(seite.dataset.pageNumber), oben: (h.scrollTop - seite.offsetTop) / seite.offsetHeight, links: (h.scrollLeft - seite.offsetLeft) / seite.offsetWidth } : null
  }

  private zumOrt(huelle: HTMLElement) {
    const o = this.start, seite = o && huelle.querySelector<HTMLElement>(`.page[data-page-number='${o.seite}']`)
    if (!seite) return
    huelle.scrollTop = seite.offsetTop + o.oben * seite.offsetHeight
    huelle.scrollLeft = seite.offsetLeft + o.links * seite.offsetWidth
  }

  private entsorgen(b: Blatt) {
    b.viewer.setDocument(null as never)
    b.ende.abort()
    b.huelle.remove()
    void b.aufgabe.destroy()
  }

  private leeren() {
    if (this.blatt) this.entsorgen(this.blatt)
    this.blatt = null
    this.melden()
  }

  private melden() {
    const v = this.blatt?.viewer
    this.rueck.stand({ seite: v?.currentPageNumber ?? 0, seiten: v?.pagesCount ?? 0, prozent: v ? Math.round(v.currentScale * 100) : 100 })
  }

  /** Mit `maus` bleibt die Stelle unter dem Zeiger, wo sie ist. */
  zoomen(faktor: number, maus?: { clientX: number; clientY: number }) {
    if (!this.blatt) return
    const { viewer: v, huelle } = this.blatt
    const halten = maus && this.stelleHalten(huelle, maus)
    this.zoom = String(Math.min(6, Math.max(0.2, v.currentScale * faktor)))
    v.currentScaleValue = this.zoom
    halten?.()
  }

  /** Merkt sich die Stelle auf dem Blatt. Der Abstand zwischen den Seiten wächst nicht mit, deshalb zählt die einzelne Seite. */
  private stelleHalten(huelle: HTMLElement, { clientX, clientY }: { clientX: number; clientY: number }) {
    let seite: HTMLElement | null = null, naechste = Infinity
    for (const s of huelle.querySelectorAll<HTMLElement>('.page')) {
      const r = s.getBoundingClientRect(), weit = Math.max(r.top - clientY, clientY - r.bottom, 0)
      if (weit < naechste) { naechste = weit; seite = s }
    }
    if (!seite) return
    const r = seite.getBoundingClientRect(), x = (clientX - r.left) / r.width, y = (clientY - r.top) / r.height
    return () => {
      const n = seite.getBoundingClientRect()
      huelle.scrollLeft += n.left + x * n.width - clientX
      huelle.scrollTop += n.top + y * n.height - clientY
    }
  }

  breite() {
    this.zoom = BREITE
    if (this.blatt) this.blatt.viewer.currentScaleValue = BREITE
  }

  blaettern(seite: number) {
    const v = this.blatt?.viewer
    if (v && seite >= 1 && seite <= v.pagesCount) v.currentPageNumber = seite
  }

  /** Ohne `richtung` beginnt eine neue Suche. Leer hebt die Markierungen auf. */
  suchen(wort: string, richtung?: 'weiter' | 'zurueck') {
    this.gesucht = wort
    if (!wort) this.rueck.fund?.(KEIN_FUND)
    if (!this.blatt) return
    delete (this.blatt.finder as { scrollMatchIntoView?: unknown }).scrollMatchIntoView
    this.finden(richtung)
  }

  private finden(richtung?: 'weiter' | 'zurueck') {
    const wort = this.gesucht
    this.blatt?.bus.dispatch('find', { source: this, type: richtung ? 'again' : '', query: wort, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: richtung === 'zurueck', matchDiacritics: false })
  }

  private doppelklick(e: MouseEvent) {
    const seite = (e.target as Element).closest<HTMLElement>('.page')
    if (!seite || !this.blatt) return
    const nr = Number(seite.dataset.pageNumber)
    const bild = this.blatt.viewer.getPageView(nr - 1)
    const r = seite.getBoundingClientRect()
    const [x, y] = bild.getPagePoint(e.clientX - r.left - seite.clientLeft, e.clientY - r.top - seite.clientTop)
    const [links, , , oben] = bild.viewport.viewBox
    this.rueck.doppelklick(nr, x - links, oben - y)
  }

  /** Scrollt zu einer Stelle und hebt sie kurz hervor. */
  markieren(s: Stelle) {
    if (!this.blatt) return
    const { huelle, viewer } = this.blatt
    const bild = viewer.getPageView(s.seite - 1)
    if (!bild) return
    const [links, , , oben] = bild.viewport.viewBox
    const [x, y] = bild.viewport.convertToViewportPoint(links + s.x, oben - s.y)
    const massstab = bild.viewport.scale
    const seite: HTMLElement = bild.div
    const marke = document.createElement('div')
    marke.className = 'pdf-marke'
    const top = seite.offsetTop + seite.clientTop + y
    Object.assign(marke.style, {
      left: `${seite.offsetLeft + seite.clientLeft + x - 4}px`, top: `${top - 3}px`,
      width: `${Math.max(s.breite * massstab, 12) + 8}px`, height: `${Math.max(s.hoehe * massstab, 12) + 6}px`,
    })
    huelle.append(marke)
    marke.addEventListener('animationend', () => marke.remove())
    huelle.scrollTo({ top: top - huelle.clientHeight / 2 })
  }

  schliessen() {
    this.weg = true
    this.groesse.disconnect()
    removeEventListener('resize', this.schaerfen)
    if (this.blatt) this.entsorgen(this.blatt)
    this.blatt = null
  }
}
