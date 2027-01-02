// Dateipfade im LaTeX-Text: farbig hinterlegt, mit Strg+Klick zu öffnen, mit Vorschau beim Zeigen.
import { RangeSetBuilder, StateEffect, StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, hoverTooltip, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { dateiOeffnen } from '../../app/anordnung'
import { adresseFreigeben } from '../../gemeinsam/adresse'
import { melden } from '../../gemeinsam/meldung'
import type { Eintrag } from '../../gemeinsam/rust'
import { useKompilieren } from '../kompilieren/kompilieren'
import { useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { bildAdresse, inhalt, vorschauArt } from '../vorschau/art'
import { pdfBibliothek } from '../pdf/ansicht'
import { kandidaten, pfadeInZeile, type Fund } from './pfadsuche'
import { springen } from './springen'
import { verweisBei, ziel } from './verweise'

const flach = (liste: Eintrag[]): string[] => liste.flatMap((e) => (e.kinder ? flach(e.kinder) : [e.pfad]))

/** Die Projektdatei, die LaTeX bei diesem Pfad nehmen würde. */
async function aufloesen(f: Fund, datei: string): Promise<string | null> {
  const alle = new Map(flach(useProjekt.getState().baum).map((p) => [p.toLowerCase(), p]))
  const ordner = (await texte()).flatMap((t) => [...t.text.matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/g)].flatMap((m) => [...m[1].matchAll(/\{([^{}]*)\}/g)].map((o) => o[1])))
  for (const k of kandidaten(f, useKompilieren.getState().haupt ?? '', datei, ordner)) {
    const da = alle.get(k.toLowerCase())
    if (da) return da
  }
  return null
}

function fundBei(state: EditorState, pos: number) {
  const zeile = state.doc.lineAt(pos)
  const f = pfadeInZeile(zeile.text).find((f) => pos >= zeile.from + f.von && pos <= zeile.from + f.bis)
  return f && { ...f, von: zeile.from + f.von, bis: zeile.from + f.bis }
}

const marke = Decoration.mark({ class: 'cm-pfad' })
function marken(view: EditorView): DecorationSet {
  const b = new RangeSetBuilder<Decoration>()
  for (const { from, to } of view.visibleRanges)
    for (let pos = from; pos <= to;) {
      const zeile = view.state.doc.lineAt(pos)
      for (const f of pfadeInZeile(zeile.text)) b.add(zeile.from + f.von, zeile.from + f.bis, marke)
      pos = zeile.to + 1
    }
  return b.finish()
}

export async function kleinbild(pfad: string): Promise<{ dom: HTMLElement; weg: () => void } | null> {
  const projekt = useProjekt.getState().projekt!.pfad
  if (vorschauArt(pfad) === 'bild') {
    const adresse = await bildAdresse(projekt, pfad)
    const dom = Object.assign(new Image(), { src: adresse, alt: '' })
    await dom.decode().catch(() => {})
    return { dom, weg: () => adresseFreigeben(adresse) }
  }
  if (vorschauArt(pfad) !== 'pdf') return null
  const { pdfjs, beilagen } = await pdfBibliothek()
  const aufgabe = pdfjs.getDocument({ data: await inhalt(projekt, pfad), ...beilagen })
  try {
    const seite = await (await aufgabe.promise).getPage(1)
    const roh = seite.getViewport({ scale: 1 })
    const viewport = seite.getViewport({ scale: Math.min(2, 560 / roh.width, 440 / roh.height) })
    const dom = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height })
    await seite.render({ canvas: dom, viewport }).promise
    return { dom, weg: () => {} }
  } finally {
    void aufgabe.destroy()
  }
}

const zeigen = (datei: () => string) => hoverTooltip(async (view, pos) => {
  const f = fundBei(view.state, pos)
  if (!f) return null
  const ziel = await aufloesen(f, datei())
  const bild = ziel ? await kleinbild(ziel).catch(() => null) : null
  return {
    pos: f.von, end: f.bis, above: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'pfad-karte'
      if (bild) dom.append(bild.dom)
      if (ziel) {
        const knopf = Object.assign(document.createElement('button'), { className: 'knopf', textContent: `${ziel} öffnen`, title: 'Oder Strg+Klick auf den Pfad' })
        knopf.onclick = () => dateiOeffnen(ziel)
        dom.append(knopf)
      } else dom.append(Object.assign(document.createElement('span'), { textContent: 'Diese Datei gibt es im Projekt nicht.' }))
      return { dom, destroy: () => bild?.weg() }
    },
  }
}, { hoverTime: 250 })

/** Was Strg+Klick an dieser Stelle öffnet: eine Datei, einen eigenen Befehl, ein Label oder eine Quelle. */
async function anklickbar(state: EditorState, pos: number, datei: string): Promise<{ von: number; bis: number; los: () => void } | null> {
  const f = fundBei(state, pos)
  if (f) {
    const da = await aufloesen(f, datei)
    return { von: f.von, bis: f.bis, los: () => (da ? dateiOeffnen(da) : melden(`„${f.pfad}“ gibt es im Projekt nicht.`)) }
  }
  const zeile = state.doc.lineAt(pos), v = verweisBei(zeile.text, pos - zeile.from), ort = v && ziel(v, await texte())
  return v && ort && { von: zeile.from + v.von, bis: zeile.from + v.bis, los: () => void springen(ort.pfad, ort.zeile, ort.von, ort.bis).catch(melden) }
}

const zeigeZiel = StateEffect.define<{ von: number; bis: number } | null>()
const zielmarke = Decoration.mark({ class: 'cm-ziel' })
const zielfeld = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(alt, tr) {
    if (tr.docChanged) alt = Decoration.none
    for (const e of tr.effects) if (e.is(zeigeZiel)) alt = e.value ? Decoration.set(zielmarke.range(e.value.von, e.value.bis)) : Decoration.none
    return alt
  },
  provide: (f) => EditorView.decorations.from(f),
})
/** Mit gedrückter Strg-Taste wird unterstrichen, was sich anklicken lässt, und die Maus zur Hand. */
const zielZeigen = (datei: () => string) => ViewPlugin.fromClass(class {
  private maus: { x: number; y: number } | null = null
  private strg = false
  private nr = 0
  constructor(readonly view: EditorView) {
    addEventListener('keydown', this.taste)
    addEventListener('keyup', this.taste)
    addEventListener('blur', this.weg)
  }
  destroy() {
    this.nr++
    removeEventListener('keydown', this.taste)
    removeEventListener('keyup', this.taste)
    removeEventListener('blur', this.weg)
  }
  private taste = (e: KeyboardEvent) => { if (e.key === 'Control' && !e.repeat) { this.strg = e.type === 'keydown'; void this.suchen() } }
  private weg = () => { this.strg = false; void this.suchen() }
  bewegt(e: MouseEvent | null) {
    this.maus = e && { x: e.clientX, y: e.clientY }
    this.strg = !!e?.ctrlKey
    if (this.strg || this.view.state.field(zielfeld).size) void this.suchen()
  }
  private async suchen() {
    const nr = ++this.nr, { view } = this, pos = this.strg && this.maus ? view.posAtCoords(this.maus) : null, { state } = view
    const neu = pos === null ? null : await anklickbar(state, pos, datei()).catch(() => null)
    // Inzwischen getippt oder weitergezogen: Dann stimmen die Stellen nicht mehr.
    if (nr !== this.nr || state.doc !== view.state.doc) return
    let alt: { von: number; bis: number } | null = null
    view.state.field(zielfeld).between(0, view.state.doc.length, (von, bis) => { alt = { von, bis } })
    if (JSON.stringify(alt) !== JSON.stringify(neu && { von: neu.von, bis: neu.bis })) view.dispatch({ effects: zeigeZiel.of(neu) })
  }
}, { eventHandlers: { mousemove(e) { this.bewegt(e) }, mouseleave() { this.bewegt(null) } } })

/** `datei` als Funktion, weil sich der Name beim Umbenennen ändert. */
export const pfade = (datei: () => string) => [
  ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = marken(view) }
    update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = marken(u.view) }
  }, { decorations: (p) => p.decorations }),
  zeigen(datei),
  zielfeld,
  zielZeigen(datei),
  EditorView.domEventHandlers({
    mousedown: (e, view) => {
      if (!e.ctrlKey || e.button) return false
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
      const zeile = pos === null ? null : view.state.doc.lineAt(pos)
      if (pos === null || !zeile || !(fundBei(view.state, pos) || verweisBei(zeile.text, pos - zeile.from))) return false
      e.preventDefault()
      void anklickbar(view.state, pos, datei()).then((z) => z?.los()).catch(melden)
      return true
    },
  }),
]
