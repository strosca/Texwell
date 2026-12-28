export type Punkt = { titel: string; tiefe: number; zeile: number }

const EBENEN = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph']

/** Überschriften einer Datei. Die Tiefe zählt ab der obersten Ebene, die vorkommt. */
export function gliederung(text: string): Punkt[] {
  const punkte: Punkt[] = []
  text.split('\n').forEach((roh, i) => {
    const zeile = roh.replace(/(^|[^\\])%.*/, '$1')
    const kopf = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{/.exec(zeile)
    if (!kopf) return
    let klammern = 1
    let ende = kopf.index + kopf[0].length
    const anfang = ende
    for (; ende < zeile.length && klammern; ende++) {
      if (zeile[ende] === '\\') ende++
      else if (zeile[ende] === '{') klammern++
      else if (zeile[ende] === '}') klammern--
    }
    const titel = zeile.slice(anfang, klammern ? ende : ende - 1).replace(/\\[a-zA-Z]+\s*|[{}]/g, '').replace(/~/g, ' ').trim()
    punkte.push({ titel: titel || 'Ohne Titel', tiefe: EBENEN.indexOf(kopf[1]), zeile: i + 1 })
  })
  const oben = Math.min(...punkte.map((p) => p.tiefe))
  return punkte.map((p) => ({ ...p, tiefe: p.tiefe - oben }))
}
