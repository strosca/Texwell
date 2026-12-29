// Die Karte zu einem Fund: Erklärung, Vorschläge, Wörterbuch. Öffnet sich mit Klick, Rechtsklick oder Strg+Punkt.
import { StateEffect, StateField, type Extension } from '@codemirror/state'
import { EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view'
import { melden } from '../../gemeinsam/meldung'
import { dokument } from '../editor/dokumente'
import { regelAbschalten, stelleIgnorieren, textGeaendert, vorschlaege, wortMerken } from './sprache'
import { istRechtschreibung } from './text'
import { fundBei, fundfeld, type Fund } from './unterstreichen'

const HOECHSTENS = 6
const karteZeigen = StateEffect.define<Tooltip | null>()

const knopf = (text: string, klasse: string, tun: () => void) => {
  const k = Object.assign(document.createElement('button'), { className: `knopf ${klasse}`, textContent: text })
  k.onclick = tun
  return k
}

function karte(view: EditorView, f: Fund, datei: () => string): Tooltip {
  const weg = () => { view.dispatch({ effects: karteZeigen.of(null) }); view.focus() }
  return {
    pos: f.von, end: f.bis, above: false,
    create: () => {
      const dom = Object.assign(document.createElement('div'), { className: 'fundkarte' })
      dom.setAttribute('role', 'dialog')
      dom.setAttribute('aria-label', 'Vorschläge')
      const wahl = Object.assign(document.createElement('div'), { className: 'wahl', textContent: 'Sucht Vorschläge …' })
      const wort = view.state.sliceDoc(f.von, f.bis)
      const unten = Object.assign(document.createElement('div'), { className: 'unten' })
      const text = view.state.doc.toString()
      const dauerhaft = istRechtschreibung(f.regel)
        ? knopf('Zum Wörterbuch hinzufügen', 'zweit', () => { weg(); void wortMerken(wort).catch(melden) })
        : knopf('Diese Regel abschalten', 'zweit', () => { weg(); void regelAbschalten(f.regel, f.meldung).catch(melden) })
      const nurHier = knopf('Hier ignorieren', 'zweit', () => { weg(); void stelleIgnorieren(text, f).catch(melden) })
      nurHier.title = 'Nur diese eine Stelle nicht mehr melden'
      unten.append(nurHier, dauerhaft)
      dom.append(Object.assign(document.createElement('p'), { textContent: f.meldung }), wahl, unten)
      dom.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); weg() } }
      const d = dokument(datei())
      void (d ? vorschlaege(d, f) : Promise.resolve([])).catch(() => []).then((liste) => {
        if (!liste.length) return void (wahl.textContent = 'Keine Vorschläge')
        const doc = view.state.doc
        wahl.replaceChildren(...liste.slice(0, HOECHSTENS).map((v) => knopf(v.neu || 'Weglassen', 'vorschlag', () => {
          if (view.state.doc === doc) view.dispatch({ changes: { from: v.von, to: v.bis, insert: v.neu }, selection: { anchor: v.von + v.neu.length }, userEvent: 'input.complete' })
          weg()
        })))
        if (dom.contains(document.activeElement) || document.activeElement === document.body) (wahl.firstElementChild as HTMLElement).focus()
      })
      return { dom }
    },
  }
}

const kartenfeld = StateField.define<Tooltip | null>({
  create: () => null,
  update(alt, tr) {
    for (const e of tr.effects) if (e.is(karteZeigen)) return e.value
    if (!alt || tr.docChanged) return null
    // Nach einem Rechtsklick setzt der Browser den Cursor erst, wenn die Karte schon offen ist.
    const { from, to } = tr.newSelection.main
    return tr.selection && (from < alt.pos || to > alt.end!) ? null : alt
  },
  provide: (f) => showTooltip.from(f),
})

function oeffnen(view: EditorView, pos: number, datei: () => string) {
  const f = fundBei(view.state, pos)
  if (f) view.dispatch({ effects: karteZeigen.of(karte(view, f, datei)) })
  return !!f
}

/** `datei` als Funktion, weil sich der Name beim Umbenennen ändert. */
export const rechtschreibung = (datei: () => string): Extension => [
  fundfeld, kartenfeld,
  EditorView.updateListener.of((u) => { if (u.docChanged) textGeaendert() }),
  EditorView.domEventHandlers({
    click: (e, view) => {
      if (e.button || e.ctrlKey || e.shiftKey || !view.state.selection.main.empty) return false
      if (!(e.target as HTMLElement).closest?.('.cm-schreibfehler, .cm-grammatik')) return false
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
      return pos !== null && oeffnen(view, pos, datei)
    },
    // Auf einem Fund statt des Menüs von Windows. Überall sonst bleibt es.
    contextmenu: (e, view) => {
      if (e.defaultPrevented) return false
      const pos = (e.target as HTMLElement).closest?.('.cm-schreibfehler, .cm-grammatik') ? view.posAtCoords({ x: e.clientX, y: e.clientY }) : null
      if (pos === null || !oeffnen(view, pos, datei)) return false
      e.preventDefault()
      return true
    },
  }),
  keymap.of([
    { key: 'Mod-.', run: (view) => {
      if (!oeffnen(view, view.state.selection.main.head, datei)) return false
      setTimeout(() => document.querySelector<HTMLElement>('.fundkarte button')?.focus())
      return true
    } },
    { key: 'Escape', run: (view) => !!view.state.field(kartenfeld) && (view.dispatch({ effects: karteZeigen.of(null) }), true) },
  ]),
]
