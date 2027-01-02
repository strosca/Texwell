import { autocompletion, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { EditorState, Transaction } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, tooltips } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { auswahl } from '../claude/einfuegen'
import { rechtschreibung } from '../sprache/karte'
import { pfade } from './pfade'
import { suchfeld } from './suchfeld'
import { privatzeichen } from './privatzeichen'
import { uebersicht } from './uebersicht'
import { vorschlaege } from './vorschlaege'

export const farben = HighlightStyle.define([
  { tag: [t.tagName, t.standard(t.variableName)], color: 'var(--code-befehl)' },
  { tag: [t.atom, t.string], color: 'var(--code-argument)' },
  { tag: [t.keyword, t.number, t.special(t.variableName)], color: 'var(--code-mathe)' },
  { tag: t.comment, color: 'var(--code-kommentar)', fontStyle: 'italic' },
  { tag: t.invalid, color: 'var(--fehler)' },
])

export const aussehen = EditorView.theme({
  '&': { color: 'var(--tinte)', backgroundColor: 'transparent', fontSize: 'var(--text-code)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--schrift-code)', lineHeight: 'var(--zeile-code)' },
  '.cm-content': { caretColor: 'var(--akzent)', paddingBottom: '40vh' },
  '.cm-cursor': { borderLeftColor: 'var(--akzent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--flaeche)', color: 'var(--leise)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--zeile-aktiv)' },
  '.cm-activeLineGutter': { color: 'var(--tinte)' },
  // Die Auswahl liegt hinter dem Text, deshalb muss die aktive Zeile durchscheinen.
  '&:has(.cm-selectionBackground) .cm-activeLine': { backgroundColor: 'transparent' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--auswahl)' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--gewaehlt)', outline: '1px solid var(--akzent)' },
  '.cm-selectionMatch, .cm-searchMatch': { backgroundColor: 'var(--hinweis)' },
  '.cm-searchMatch-selected': { backgroundColor: 'var(--auswahl)' },
  '.cm-panels': { backgroundColor: 'var(--flaeche)', color: 'var(--tinte)', borderColor: 'var(--linie)', fontFamily: 'var(--schrift)' },
  '.cm-tooltip': { backgroundColor: 'var(--flaeche)', color: 'var(--tinte)', border: '1px solid var(--linie)', borderRadius: 'var(--rund-klein)', boxShadow: 'var(--schatten)', overflow: 'hidden' },
  // Die Karte mit Titel oder Bild steht neben der Liste und wäre sonst abgeschnitten.
  '.cm-tooltip.cm-tooltip-autocomplete': { overflow: 'visible' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { borderRadius: 'var(--rund-klein)', fontFamily: 'var(--schrift-code)', maxHeight: '15em' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--gewaehlt)', color: 'var(--tinte)' },
  '.cm-completionDetail': { color: 'var(--leise)', fontStyle: 'normal' },
  '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--akzent)', fontWeight: '600' },
  '.cm-completionInfo': { padding: '6px 10px', maxWidth: '320px' },
  '.cm-completionInfo img, .cm-completionInfo canvas': { display: 'block', maxWidth: '220px', maxHeight: '220px', background: 'var(--blatt)' },
  '.cm-schreibfehler': { textDecoration: 'underline wavy var(--fund-schreibung) 1px', textUnderlineOffset: '3px', textDecorationSkipInk: 'none' },
  '.cm-grammatik': { textDecoration: 'underline wavy var(--fund-grammatik) 1px', textUnderlineOffset: '3px', textDecorationSkipInk: 'none' },
  '.cm-ziel': { cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px' },
  '.cm-pfad, .cm-pfad *': { color: 'var(--code-pfad)' },
  '.cm-pfad': { backgroundColor: 'color-mix(in srgb, var(--code-pfad) 13%, transparent)', borderRadius: '4px', boxShadow: '0 0 0 1px color-mix(in srgb, var(--code-pfad) 13%, transparent)' },
})

const deutsch = EditorState.phrases.of({
  'current match': 'aktueller Treffer', 'on line': 'in Zeile', 'replaced $ matches': '$ Treffer ersetzt',
  'replaced match on line $': 'Treffer in Zeile $ ersetzt', 'Go to line': 'Gehe zu Zeile', go: 'los',
})

export const latex = StreamLanguage.define(stex)

/** Doppelklick im Text zeigt die Stelle im PDF, wie der Doppelklick im PDF die Zeile im Text. */
const imPdfZeigen = (zeigen: (leise: boolean) => void) => EditorView.domEventHandlers({
  // Erst nach dem Klick hat der Editor den Cursor versetzt.
  dblclick: (e) => { if (!e.ctrlKey) setTimeout(() => zeigen(true)); return false },
})

export function editorZustand(text: string, datei: () => string, melden: { geaendert: () => void; speichern: () => void; kompilieren: () => void; imPdf: (leise?: boolean) => void; text: () => void; cursor: (zeile: number, spalte: number, markiert: number) => void }) {
  const pfad = datei()
  return EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), history(), drawSelection(),
      bracketMatching(), highlightSelectionMatches(), search({ top: true, createPanel: suchfeld }), EditorView.lineWrapping,
      /\.(tex|sty|cls|ltx|def|tikz)$/i.test(pfad) ? [latex, uebersicht, privatzeichen, autocompletion({ override: [vorschlaege], icons: false }), pfade(datei), imPdfZeigen(melden.imPdf)] : [],
      // Am Fenster statt im Slot, sonst schneidet dessen Rand die Vorschau ab.
      tooltips({ parent: document.body }),
      auswahl(datei),
      /\.(tex|ltx)$/i.test(pfad) ? rechtschreibung(datei) : [],
      syntaxHighlighting(farben), aussehen, deutsch,
      EditorView.contentAttributes.of({ 'aria-label': pfad }),
      keymap.of([
        { key: 'Mod-s', run: () => (melden.speichern(), true), preventDefault: true },
        { key: 'Mod-Enter', run: () => (melden.kompilieren(), true), preventDefault: true },
        { key: 'Alt-Enter', run: () => (melden.imPdf(), true), preventDefault: true },
        ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.view.hasFocus && (u.selectionSet || u.docChanged || u.focusChanged)) {
          const { head, from, to } = u.state.selection.main, zeile = u.state.doc.lineAt(head)
          melden.cursor(zeile.number, head - zeile.from + 1, to - from)
        }
        if (u.docChanged) melden.text()
        if (u.docChanged && !u.transactions.some((tr) => tr.annotation(Transaction.remote))) melden.geaendert()
      }),
    ],
  })
}
