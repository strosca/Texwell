// Erkennt Dateipfade in einer Zeile LaTeX. Reine Funktionen, ohne Oberfläche.
export type Fund = { pfad: string; von: number; bis: number; art: 'tex' | 'bild' | 'bib' | 'datei' }

const BEFEHL = /\\(input|include|subfile|includegraphics|includesvg|includepdf|addbibresource|bibliography|lstinputlisting|verbatiminput)\*?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g
/** Auch ohne eigenen Befehl erkennbar, etwa in pgfplots: table {daten/messung.dat} */
const LOSE = /\{([^{}\\\s,=]+\.(?:tex|dat|csv|tsv|txt|png|jpe?g|pdf|svg|eps|bib))\}/gi
const ARTEN: Record<string, Fund['art']> = { input: 'tex', include: 'tex', subfile: 'tex', includegraphics: 'bild', includesvg: 'bild', includepdf: 'bild', addbibresource: 'bib', bibliography: 'bib' }

export function pfadeInZeile(zeile: string): Fund[] {
  const kommentar = /(^|[^\\])(?:\\\\)*%/.exec(zeile)
  const text = kommentar ? zeile.slice(0, kommentar.index + kommentar[0].length - 1) : zeile
  const funde: Fund[] = []
  for (const m of text.matchAll(BEFEHL)) {
    let ab = m.index + m[0].length - 1 - m[2].length
    for (const teil of m[2].split(',')) {
      const pfad = teil.trim()
      const von = ab + teil.length - teil.trimStart().length
      if (pfad && !/[\\#]/.test(pfad)) funde.push({ pfad, von, bis: von + pfad.length, art: ARTEN[m[1]] ?? 'datei' })
      ab += teil.length + 1
    }
  }
  for (const m of text.matchAll(LOSE)) {
    const von = m.index + 1
    if (!funde.some((f) => f.von <= von && von < f.bis)) funde.push({ pfad: m[1], von, bis: von + m[1].length, art: 'datei' })
  }
  return funde.sort((a, b) => a.von - b.von)
}

const ENDUNGEN: Record<Fund['art'], string[]> = { tex: ['.tex', ''], bild: ['', '.pdf', '.png', '.jpg', '.jpeg', '.svg', '.eps'], bib: ['', '.bib'], datei: ['', '.tex'] }
const ordnerVon = (p: string) => p.slice(0, p.lastIndexOf('/') + 1)

function glatt(pfad: string): string | null {
  const teile: string[] = []
  for (const t of pfad.split('/')) {
    if (t === '..') { if (teile.pop() === undefined) return null }
    else if (t && t !== '.') teile.push(t)
  }
  return teile.join('/')
}

/** Mögliche Projektdateien, die wahrscheinlichste zuerst. LaTeX sucht ab dem Ordner der Hauptdatei. */
export function kandidaten(f: Fund, haupt: string, datei: string, bildordner: string[]): string[] {
  const basen = [ordnerVon(haupt), ...(f.art === 'bild' ? bildordner.flatMap((o) => [`${ordnerVon(haupt)}${o}/`, `${o}/`]) : []), ordnerVon(datei), '']
  return [...new Set(basen.flatMap((b) => ENDUNGEN[f.art].map((e) => glatt(b + f.pfad + e))).filter((p): p is string => !!p))]
}
