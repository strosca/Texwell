// Macht \private{…} im Text erkennbar: Farbe und ein Schloss davor. Nur gemalt, in der Datei ändert sich nichts.
import type { Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate, WidgetType } from '@codemirror/view'
import { marken } from '../privat/finden'

const ERKLAERUNG = 'Vor Claude verborgen: Es sieht hier nur einen Platzhalter. Im PDF steht der Text ganz normal.'

class Schloss extends WidgetType {
  eq() { return true }
  ignoreEvent() { return false }
  toDOM() {
    const s = document.createElement('span')
    s.className = 'cm-schloss'
    s.title = ERKLAERUNG
    s.setAttribute('aria-hidden', 'true')
    return s
  }
}
const SCHLOSS = Decoration.widget({ widget: new Schloss(), side: 1 })
const GANZ = Decoration.mark({ class: 'cm-privat', attributes: { title: ERKLAERUNG } })
const DRUMHERUM = Decoration.mark({ class: 'cm-privat-befehl' })

function malen(view: EditorView): DecorationSet {
  const liste: Range<Decoration>[] = []
  for (const m of marken(view.state.doc.toString())) liste.push(SCHLOSS.range(m.ab), GANZ.range(m.ab, m.bis + 1), DRUMHERUM.range(m.ab, m.von), DRUMHERUM.range(m.bis, m.bis + 1))
  return Decoration.set(liste, true)
}

const SYMBOL = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path d='M5 7V5a3 3 0 016 0v2' fill='none' stroke='#000' stroke-width='1.8'/><rect x='3' y='7' width='10' height='7.5' rx='1.8'/></svg>")}") center / contain no-repeat`

export const privatzeichen = [
  ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = malen(view) }
    update(u: ViewUpdate) { if (u.docChanged) this.decorations = malen(u.view) }
  }, { decorations: (p) => p.decorations }),
  EditorView.theme({
    '.cm-privat': { backgroundColor: 'var(--nur-du)', borderRadius: '4px', padding: '1px 0' },
    '.cm-privat-befehl, .cm-privat-befehl *': { color: 'var(--leise)' },
    '.cm-schloss': { display: 'inline-block', width: '1em', height: '1em', marginRight: '2px', verticalAlign: '-0.12em', background: 'var(--akzent-zwei)', mask: SYMBOL },
  }),
]
