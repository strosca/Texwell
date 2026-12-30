// Dateipfade im LaTeX-Text: farbig hinterlegt, mit Strg+Klick zu öffnen, mit Vorschau beim Zeigen.
import { RangeSetBuilder, type EditorState } from '@codemirror/state'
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

async function kleinbild(pfad: string): Promise<{ dom: HTMLElement; weg: () => void } | null> {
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

/** `datei` als Funktion, weil sich der Name beim Umbenennen ändert. */
export const pfade = (datei: () => string) => [
  ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = marken(view) }
    update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = marken(u.view) }
  }, { decorations: (p) => p.decorations }),
  zeigen(datei),
  EditorView.domEventHandlers({
    mousedown: (e, view) => {
      if (!e.ctrlKey || e.button) return false
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
      const f = pos === null ? undefined : fundBei(view.state, pos)
      if (!f) return false
      e.preventDefault()
      void aufloesen(f, datei()).then((ziel) => (ziel ? dateiOeffnen(ziel) : melden(`„${f.pfad}“ gibt es im Projekt nicht.`))).catch(melden)
      return true
    },
  }),
]
