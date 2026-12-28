import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { EditorState, Transaction } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const farben = HighlightStyle.define([
  { tag: [t.tagName, t.standard(t.variableName)], color: 'var(--code-befehl)' },
  { tag: [t.atom, t.string], color: 'var(--code-argument)' },
  { tag: [t.keyword, t.number, t.special(t.variableName)], color: 'var(--code-mathe)' },
  { tag: t.comment, color: 'var(--code-kommentar)', fontStyle: 'italic' },
  { tag: t.invalid, color: 'var(--fehler)' },
])

const aussehen = EditorView.theme({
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
  '.cm-textfield': { backgroundColor: 'var(--grund)', border: '1px solid var(--linie)', borderRadius: '6px' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--gewaehlt)', border: 'none', borderRadius: '6px' },
})

const deutsch = EditorState.phrases.of({
  Find: 'Suchen', Replace: 'Ersetzen', next: 'weiter', previous: 'zurück', all: 'alle', 'match case': 'Groß/klein',
  'by word': 'ganzes Wort', regexp: 'Regex', replace: 'ersetzen', 'replace all': 'alle ersetzen', close: 'schließen',
  'current match': 'aktueller Treffer', 'on line': 'in Zeile', 'replaced $ matches': '$ Treffer ersetzt',
  'replaced match on line $': 'Treffer in Zeile $ ersetzt', 'Go to line': 'Gehe zu Zeile', go: 'los',
})

const latex = StreamLanguage.define(stex)

export function editorZustand(text: string, pfad: string, melden: { geaendert: () => void; speichern: () => void }) {
  return EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), history(), drawSelection(),
      bracketMatching(), highlightSelectionMatches(), search({ top: true }), EditorView.lineWrapping,
      /\.(tex|sty|cls|ltx|def|tikz)$/i.test(pfad) ? latex : [],
      syntaxHighlighting(farben), aussehen, deutsch,
      EditorView.contentAttributes.of({ 'aria-label': pfad }),
      keymap.of([
        { key: 'Mod-s', run: () => (melden.speichern(), true), preventDefault: true },
        ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !u.transactions.some((tr) => tr.annotation(Transaction.remote))) melden.geaendert()
      }),
    ],
  })
}
