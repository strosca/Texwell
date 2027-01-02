// Unterstreichungen im Editor. Sie wandern beim Tippen mit und verschwinden, sobald man ihre Stelle ändert.
import { StateEffect, StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import { istRechtschreibung } from './text'
import type { Diagnose } from './ltex'

export type Fund = { von: number; bis: number; regel: string; meldung: string; diagnose: Diagnose; /** Vorschlag aus Texwells eigenen Regeln, LTeX+ kennt den Fund nicht. */ neu?: string }

export const fundeSetzen = StateEffect.define<Fund[]>()

const marke = (f: Fund) => Decoration.mark({ class: istRechtschreibung(f.regel) ? 'cm-schreibfehler' : 'cm-grammatik', fund: f }).range(f.von, f.bis)

export const fundfeld = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(alt, tr) {
    let neu = alt
    if (tr.docChanged && alt.size) {
      const beruehrt: [number, number][] = []
      tr.changes.iterChangedRanges((von, bis) => beruehrt.push([von, bis]))
      neu = alt.update({ filter: (von, bis) => !beruehrt.some(([a, b]) => a <= bis && b >= von) }).map(tr.changes)
    }
    for (const e of tr.effects) if (e.is(fundeSetzen)) neu = Decoration.set(e.value.map(marke), true)
    return neu
  },
  provide: (f) => EditorView.decorations.from(f),
})

/** Alle Funde, dort wo sie gerade stehen. */
export function fundeIn(state: EditorState): Fund[] {
  const liste: Fund[] = []
  // Nur LaTeX-Dateien haben das Feld.
  for (const i = (state.field(fundfeld, false) ?? Decoration.none).iter(); i.value; i.next()) liste.push({ ...(i.value.spec.fund as Fund), von: i.from, bis: i.to })
  return liste
}

/** Der engste Fund an dieser Stelle. */
export const fundBei = (state: EditorState, pos: number) =>
  fundeIn(state).filter((f) => f.von <= pos && f.bis >= pos).sort((a, b) => a.bis - a.von - (b.bis - b.von))[0]
