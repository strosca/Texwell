// Suchen und Ersetzen im Editor (Strg+F).
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, SearchQuery, setSearchQuery } from '@codemirror/search'
import { runScopeHandlers, type EditorView, type Panel, type ViewUpdate } from '@codemirror/view'

const HOECHSTENS = 999

export function suchfeld(view: EditorView): Panel {
  const dom = document.createElement('div')
  dom.className = 'suchfeld'
  type Werte = { titel?: string; className?: string; textContent?: string; type?: string; placeholder?: string; value?: string; spellcheck?: boolean; onclick?: () => void }
  const el = <K extends 'input' | 'button' | 'span' | 'div'>(name: K, werte: Werte, ...inhalt: Node[]): HTMLElementTagNameMap[K] => {
    const { titel, ...rest } = werte
    const e = document.createElement(name)
    Object.assign(e, rest)
    if (titel) { e.title = titel; e.setAttribute('aria-label', titel.replace(/ \(.*/, '')) }
    e.append(...inhalt)
    return e
  }
  const start = getSearchQuery(view.state)
  const schalter = (text: string, titel: string, an: boolean) => {
    const b = el('button', { type: 'button', className: 'knopf', textContent: text, titel })
    b.setAttribute('aria-pressed', String(an))
    b.onclick = () => { b.setAttribute('aria-pressed', String(b.ariaPressed !== 'true')); anwenden(); suche.focus() }
    return b
  }
  const knopf = (text: string, titel: string, tun: (v: EditorView) => boolean, klasse = 'knopf') => el('button', { type: 'button', className: klasse, textContent: text, titel, onclick: () => void tun(view) })

  const suche = el('input', { type: 'text', placeholder: 'Suchen', value: start.search, spellcheck: false, titel: 'Suchen' })
  suche.setAttribute('main-field', 'true')
  const ersatz = el('input', { type: 'text', placeholder: 'Ersetzen durch', value: start.replace, spellcheck: false, titel: 'Ersetzen durch' })
  const zahl = el('span', { className: 'zahl' })
  zahl.setAttribute('role', 'status')
  const gross = schalter('Aa', 'Groß- und Kleinschreibung beachten', start.caseSensitive)
  const wort = schalter('Wort', 'Nur ganze Wörter', start.wholeWord)
  const regex = schalter('.*', 'Regulärer Ausdruck', start.regexp)

  dom.append(
    el('div', { className: 'reihe' }, el('div', { className: 'feld' }, suche, zahl), gross, wort, regex, knopf('↑', 'Voriger Treffer (Umschalt+Eingabe)', findPrevious), knopf('↓', 'Nächster Treffer (Eingabe)', findNext), knopf('✕', 'Suche im Text schließen (Esc)', closeSearchPanel)),
    el('div', { className: 'reihe' }, el('div', { className: 'feld' }, ersatz), knopf('Ersetzen', 'Diesen Treffer ersetzen (Eingabe)', replaceNext, 'knopf zweit'), knopf('Alle ersetzen', 'Alle Treffer ersetzen', replaceAll, 'knopf zweit')),
  )

  function anwenden() {
    const an = (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true'
    const query = new SearchQuery({ search: suche.value, replace: ersatz.value, caseSensitive: an(gross), wholeWord: an(wort), regexp: an(regex) })
    if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) })
  }
  function zaehlen() {
    const query = getSearchQuery(view.state)
    if (!query.search) return void (zahl.textContent = '')
    if (!query.valid) return void (zahl.textContent = 'ungültig')
    const { from, to } = view.state.selection.main
    let n = 0, hier = 0
    const lauf = query.getCursor(view.state)
    for (let t = lauf.next(); !t.done && n < HOECHSTENS; t = lauf.next()) {
      n++
      if (t.value.from === from && t.value.to === to) hier = n
    }
    const alle = n >= HOECHSTENS ? `über ${n}` : String(n)
    zahl.textContent = !n ? 'kein Treffer' : hier ? `${hier} von ${alle}` : `${alle} Treffer`
  }
  suche.oninput = ersatz.oninput = anwenden
  dom.onkeydown = (e) => {
    if (runScopeHandlers(view, e, 'search-panel')) e.preventDefault()
    else if (e.key === 'Enter' && (e.target === suche || e.target === ersatz)) {
      e.preventDefault()
      ;(e.target === ersatz ? replaceNext : e.shiftKey ? findPrevious : findNext)(view)
    }
  }
  zaehlen()
  return {
    dom,
    top: true,
    mount: () => suche.select(),
    update(u: ViewUpdate) {
      let neu = u.docChanged || u.selectionSet
      for (const t of u.transactions) for (const e of t.effects) {
        if (!e.is(setSearchQuery)) continue
        neu = true
        // Strg+F mit markiertem Text setzt das Suchwort von außen.
        if (e.value.search !== suche.value) suche.value = e.value.search
        if (e.value.replace !== ersatz.value) ersatz.value = e.value.replace
      }
      if (neu) zaehlen()
    },
  }
}
