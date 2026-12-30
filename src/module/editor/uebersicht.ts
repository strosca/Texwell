// Hilfen beim Lesen: Linien zwischen Anfang und Ende, Wellen vor Überschriften, Farben für Klammern, eingerückte Umbrüche, Einklappen.
// Alles davon ist nur gemalt. Am Text ändert sich nichts, und beim Kopieren kommt nichts davon mit.
import { codeFolding, foldGutter, foldService, getIndentUnit, indentService } from '@codemirror/language'
import { EditorState, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate, WidgetType } from '@codemirror/view'
import { faltbar, haengend, naechsterEinzug, struktur, TAB, umgebend, type Struktur } from './struktur'

const feld = StateField.define<Struktur>({
  create: (s) => struktur(s.doc.toString()),
  update: (alt, tr) => (tr.docChanged ? struktur(tr.newDoc.toString()) : alt),
})

/** Platz vor einer Überschrift, je höher die Ebene, desto mehr. Bis `\subsection` steht darin eine Welle. */
const PLATZ = [42, 42, 30, 22, 12]
class Trennung extends WidgetType {
  constructor(readonly ebene: number) { super() }
  eq(t: Trennung) { return t.ebene === this.ebene }
  get estimatedHeight() { return PLATZ[this.ebene]! }
  ignoreEvent() { return false }
  toDOM() {
    const d = document.createElement('div')
    d.className = `cm-trennung cm-trennung-${this.ebene}`
    d.style.height = `${PLATZ[this.ebene]}px`
    d.setAttribute('aria-hidden', 'true')
    return d
  }
}
const TRENNUNGEN = PLATZ.map((_, i) => Decoration.widget({ widget: new Trennung(i), block: true, side: -1 }))
// Was Platz zwischen den Zeilen braucht, muss aus dem Zustand kommen, nicht aus der Ansicht.
const trennungen = StateField.define<DecorationSet>({
  create: (s) => trennen(s),
  update: (alt, tr) => (tr.docChanged ? trennen(tr.state) : alt),
  provide: (f) => EditorView.decorations.from(f),
})
const trennen = (s: EditorState) => {
  const orte = s.field(feld).titel.filter((t) => t.zeile > 1 && t.ebene < PLATZ.length)
  return Decoration.set(orte.filter((t, i) => t.ort !== orte[i - 1]?.ort).map((t) => TRENNUNGEN[t.ebene]!.range(t.ort)))
}
const WELLE = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='14' height='6'><path d='M-3.5 3q3.5 -4 7 0t7 0t7 0' fill='none' stroke='#000' stroke-width='1.2'/></svg>")}") repeat-x 0 50% / 14px 6px`

const PAAR = Decoration.mark({ class: 'cm-paar' })
const KLAMMERN = [0, 1, 2, 3].map((i) => Decoration.mark({ class: `cm-klammer-${i}` }))

function malen(view: EditorView): DecorationSet {
  const { state } = view, { doc } = state, s = state.field(feld), liste: Range<Decoration>[] = []
  const hier = umgebend(s, doc.lineAt(state.selection.main.head).number)
  const titel = new Map(s.titel.map((t) => [t.zeile, t.ebene]))
  if (hier && !/^[{$\\]/.test(hier.name)) liste.push(PAAR.range(hier.auf, hier.aufEnde), PAAR.range(hier.zu, hier.zuEnde))
  let fertig = 0
  for (const { from, to } of view.visibleRanges) {
    const erste = Math.max(fertig + 1, doc.lineAt(from).number), letzte = doc.lineAt(to).number
    const nah = s.bloecke.filter((b) => b.name !== 'document' && b.zeile < letzte && b.bis > erste)
    for (let n = erste; n <= letzte; n++) {
      const zeile = doc.line(n), spalten = new Map<number, boolean>()
      for (const b of nah) if (b.zeile < n && b.bis > n) spalten.set(b.spalte, spalten.get(b.spalte) || b === hier)
      const striche = [...spalten].map(([spalte, aktiv]) => [`var(--fuehrung${aktiv ? '-aktiv' : ''})`, `calc(5px + ${spalte}ch) 0`, aktiv ? '2px 100%' : '1px 100%'])
      const ebene = titel.get(n)
      // Bricht die erste Zeile um, beginnt die Linie schon neben ihrer Fortsetzung.
      if (zeile.length > 20) for (const [spalte, aktiv] of new Map(nah.filter((b) => b.zeile === n).map((b) => [b.spalte, b === hier] as const)))
        striche.push([`var(--fuehrung${aktiv ? '-aktiv' : ''})`, `calc(5px + ${spalte}ch) 100%`, `${aktiv ? 2 : 1}px calc(100% - 1lh)`])
      const tiefe = zeile.length > 40 ? haengend(zeile.text) : 0
      const stil = [
        tiefe && `--einzug:${tiefe}ch`,
        // Einzeln statt als `background`, sonst verlöre die aktive Zeile ihre Farbe.
        striche.length && `background-image:${striche.map(([farbe]) => `linear-gradient(${farbe},${farbe})`).join(',')};background-position:${striche.map((x) => x[1]).join(',')};background-size:${striche.map((x) => x[2]).join(',')};background-repeat:no-repeat`,
      ].filter(Boolean).join(';')
      if (stil || ebene !== undefined) liste.push(Decoration.line({ class: ebene === undefined ? '' : 'cm-titel', attributes: stil ? { style: stil } : {} }).range(zeile.from))
    }
    fertig = letzte
    for (const k of s.klammern) if (k.ort >= from && k.ort < to) liste.push(KLAMMERN[k.tiefe ? 1 + ((k.tiefe - 1) % 3) : 0].range(k.ort, k.ort + 1))
  }
  return Decoration.set(liste, true)
}

const linien = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = malen(view) }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || u.selectionSet) this.decorations = malen(u.view) }
}, { decorations: (p) => p.decorations })

const pfeil = (offen: boolean) => {
  const p = document.createElement('span')
  p.className = offen ? 'cm-klappe' : 'cm-klappe zu'
  p.textContent = '›'
  p.title = offen ? 'Einklappen' : 'Ausklappen'
  return p
}

export const uebersicht = [
  feld,
  trennungen,
  linien,
  EditorState.tabSize.of(TAB),
  foldService.of((state, von, bis) => faltbar(state.field(feld), state.doc, von, bis)),
  // Nach der Eingabetaste stehen Argumente untereinander.
  indentService.of((kontext, ort) => {
    const { doc } = kontext.state, zeile = doc.lineAt(ort)
    const davor = doc.sliceString(doc.line(Math.max(1, zeile.number - 60)).from, ort).split('\n')
    return naechsterEinzug(davor, getIndentUnit(kontext.state)) ?? undefined
  }),
  codeFolding({ placeholderText: '…' }),
  foldGutter({ markerDOM: pfeil }),
  EditorState.phrases.of({ unfold: 'Ausklappen', 'folded code': 'eingeklappter Text' }),
  EditorView.theme({
    // Umbrochene Zeilen gehen dort weiter, wo die Zeile oder ihr Argument beginnt.
    '.cm-line': { paddingLeft: 'calc(10px + var(--einzug, 0ch))', textIndent: 'calc(-1 * var(--einzug, 0ch))' },
    '.cm-titel': { fontWeight: '700' },
    // Vor Kapiteln und Abschnitten über die ganze Breite, vor Unterabschnitten ein kurzes Stück.
    '.cm-trennung': { marginLeft: '10px', marginRight: '14px' },
    '.cm-trennung-0, .cm-trennung-1, .cm-trennung-2, .cm-trennung-3': { background: 'var(--trennung)', mask: WELLE },
    '.cm-trennung-3': { width: '70px' },
    '.cm-paar': { backgroundColor: 'var(--fuehrung-paar)', borderRadius: '3px' },
    '.cm-klammer-0': { color: 'var(--leise)' },
    '.cm-klammer-1': { color: 'var(--klammer-1)' },
    '.cm-klammer-2': { color: 'var(--klammer-2)' },
    '.cm-klammer-3': { color: 'var(--klammer-3)' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 2px 0 14px' },
    '.cm-foldGutter .cm-gutterElement': { width: '14px', cursor: 'pointer' },
    '.cm-klappe': { display: 'block', textAlign: 'center', transform: 'rotate(90deg)', opacity: '0', transition: 'opacity 0.15s' },
    '.cm-klappe.zu': { transform: 'none', opacity: '1', color: 'var(--akzent)' },
    '.cm-gutters:hover .cm-klappe': { opacity: '1' },
    '.cm-foldPlaceholder': { margin: '0 4px', padding: '0 8px', color: 'var(--leise)', backgroundColor: 'var(--gewaehlt)', border: 'none', borderRadius: '6px' },
  }),
]
