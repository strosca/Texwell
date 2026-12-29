// Was im LaTeX-Text zusammengehört: Umgebungen, Klammern, Überschriften. Reine Funktionen, ohne Oberfläche.

/** Von `\begin{…}` bis `\end{…}`, ebenso `{ }`, `\[ \]` und `$$ $$`. Zeilen zählen ab 1. */
export type Block = { name: string; auf: number; aufEnde: number; zu: number; zuEnde: number; zeile: number; bis: number; /** Einzug, an dem die Linie steht. */ spalte: number }
export type Titel = { ort: number; zeile: number; ebene: number; /** So weit reicht der Abschnitt. */ ende: number }
export type Struktur = { bloecke: Block[]; klammern: { ort: number; tiefe: number }[]; titel: Titel[] }

export const TAB = 4
const EBENEN = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph']
const WOERTLICH = /^(verbatim|Verbatim|BVerbatim|LVerbatim|lstlisting|minted|alltt|comment|filecontents|luacode)\*?$/
const MARKEN = /\\(begin|end)[ \t]*\{([^{}\n]*)\}|\\(part|chapter|section|subsection|subsubsection|paragraph)\*?(?=[ \t]*[[{])|\\(?:verb|lstinline)\*?([^\sa-zA-Z*{[]).*?\4|\\(?:url|path|nolinkurl|href)[ \t]*\{[^{}\n]*\}|\\[^]|%[^\n]*|\$\$|[{}]/g

export function einzug(zeile: string) {
  let n = 0
  for (const z of zeile) {
    if (z === ' ') n++
    else if (z === '\t') n += TAB - (n % TAB)
    else break
  }
  return n
}

export function struktur(text: string): Struktur {
  const bloecke: Block[] = [], klammern: Struktur['klammern'] = [], titel: Titel[] = []
  const offen: { name: string; ort: number; ende: number; zeile: number; spalte: number }[] = []
  let zeile = 1, anfang = 0, tiefe = 0, schluss = text.length
  const spalte = () => einzug(text.slice(anfang, anfang + 200))
  const auf = (name: string, ort: number, ende: number) => offen.push({ name, ort, ende, zeile, spalte: spalte() })
  const zu = (i: number, ort: number, ende: number) => {
    const o = offen[i]
    // Was darin offen blieb, gehört zu nichts. Eine vergessene Klammer verschiebt so nicht den Rest.
    for (const v of offen.splice(i)) if (v.name === '{') tiefe--
    if (zeile > o.zeile) bloecke.push({ name: o.name, auf: o.ort, aufEnde: o.ende, zu: ort, zuEnde: ende, zeile: o.zeile, bis: zeile, spalte: Math.min(o.spalte, spalte()) })
  }
  MARKEN.lastIndex = 0
  for (let m = MARKEN.exec(text); m; m = MARKEN.exec(text)) {
    const [t, art, name, ueberschrift] = m, ort = m.index, ende = ort + t.length
    for (let n = text.indexOf('\n', anfang); n >= 0 && n < ort; n = text.indexOf('\n', anfang)) { zeile++; anfang = n + 1 }
    if (art === 'begin') {
      auf(name, ort, ende)
      if (WOERTLICH.test(name)) {
        const weiter = text.indexOf(`\\end{${name}}`, ende)
        if (weiter >= 0) MARKEN.lastIndex = weiter
      }
    } else if (art === 'end') {
      if (name === 'document') schluss = ort
      const i = offen.findLastIndex((o) => o.name === name)
      if (i >= 0) zu(i, ort, ende)
    } else if (ueberschrift) {
      if (offen.at(-1)?.name !== '{') titel.push({ ort: anfang, zeile, ebene: EBENEN.indexOf(ueberschrift), ende: 0 })
    } else if (t === '{') {
      auf('{', ort, ende)
      klammern.push({ ort, tiefe: tiefe++ })
    } else if (t === '}') {
      if (offen.at(-1)?.name === '{') {
        zu(offen.length - 1, ort, ende)
        klammern.push({ ort, tiefe })
      }
    } else if (t === '\\[') auf(t, ort, ende)
    else if (t === '\\]') { if (offen.at(-1)?.name === '\\[') zu(offen.length - 1, ort, ende) }
    else if (t === '$$') { if (offen.at(-1)?.name === t) zu(offen.length - 1, ort, ende); else auf(t, ort, ende) }
  }
  titel.forEach((a, i) => {
    let j = i + 1
    while (j < titel.length && titel[j].ebene > a.ebene) j++
    a.ende = j < titel.length ? titel[j].ort : Math.max(schluss, a.ort)
  })
  return { bloecke, klammern, titel }
}

/** Der engste Block um eine Zeile, `document` zählt nicht. */
export const umgebend = (s: Struktur, zeile: number) =>
  s.bloecke.reduce<Block | null>((eng, b) => (b.name !== 'document' && b.zeile <= zeile && b.bis >= zeile && (!eng || b.auf > eng.auf) ? b : eng), null)

/** Was sich an dieser Zeile einklappen lässt. */
export function faltbar(s: Struktur, text: { sliceString(von: number, bis: number): string }, anfang: number, ende: number): { from: number; to: number } | null {
  const t = s.titel.find((t) => t.ort === anfang)
  if (t) {
    const bis = ende + text.sliceString(ende, t.ende).trimEnd().length
    return bis > ende ? { from: ende, to: bis } : null
  }
  const b = s.bloecke.filter((b) => b.name !== 'document' && b.auf >= anfang && b.auf <= ende).sort((a, b) => b.bis - a.bis)[0]
  return b && b.zu > ende ? { from: ende, to: b.zu } : null
}
