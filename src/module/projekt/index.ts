// Findet in den Texten Hauptdatei, Engine, Labels und Quellen. Reine Funktionen, ohne Oberfläche.
import type { Engine, Projekttext } from '../../gemeinsam/rust'

export const ohneKommentare = (text: string) => text.replace(/(^|[^\\])((?:\\\\)*)%.*/gm, '$1$2')

/** Hauptdatei: hat \documentclass und \begin{document}. Oben im Projekt und „main“ gewinnen. */
export function hauptdateiRaten(texte: Projekttext[]): string | null {
  const wertung = texte
    .filter((t) => /\.(tex|ltx)$/i.test(t.pfad))
    .flatMap(({ pfad, text }) => {
      const rein = ohneKommentare(text)
      const klasse = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/.exec(rein)
      if (!klasse) return []
      const name = pfad.split('/').pop()!.toLowerCase()
      let punkte = -10 * (pfad.split('/').length - 1)
      if (/\\begin\s*\{document\}/.test(rein)) punkte += 40
      if (/^(subfiles|standalone)$/.test(klasse[1].trim())) punkte -= 60
      if (name === 'main.tex') punkte += 8
      else if (/^(thesis|arbeit|hauptdatei|master|paper|dokument)/.test(name)) punkte += 4
      if (/\\(input|include|subfile)\s*\{/.test(rein)) punkte += 5
      return [{ pfad, punkte }]
    })
  wertung.sort((a, b) => b.punkte - a.punkte || a.pfad.localeCompare(b.pfad))
  return wertung[0]?.pfad ?? null
}

export function engineRaten(text: string): Engine {
  const wunsch = /^\s*%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*(\w+)/im.exec(text)?.[1].toLowerCase()
  if (wunsch === 'xelatex' || wunsch === 'lualatex' || wunsch === 'pdflatex') return wunsch
  const rein = ohneKommentare(text)
  if (/\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\b(luacode|luatexja)\b/.test(rein) || /\\directlua\b/.test(rein)) return 'lualatex'
  return /\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\b(fontspec|unicode-math|polyglossia|mathspec)\b/.test(rein) ? 'xelatex' : 'pdflatex'
}

export type Quelle = { schluessel: string; titel: string; autor: string; jahr: string }

export function labels(texte: Projekttext[]) {
  return texte.filter((t) => /\.(tex|ltx)$/i.test(t.pfad)).flatMap((t) =>
    [...ohneKommentare(t.text).matchAll(/\\label\s*\{([^}]+)\}|\blabel\s*=\s*\{?([^},\]\s]+)/g)].map((m) => ({ name: m[1] ?? m[2], pfad: t.pfad })))
}

const saeubern = (t: string) => t.replace(/\\["'`^~=.]\s*\{?(\w)\}?/g, '$1').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()

export function quellen(texte: Projekttext[]): Quelle[] {
  const liste: Quelle[] = []
  for (const { pfad, text } of texte) {
    if (/\.(tex|ltx)$/i.test(pfad)) for (const m of ohneKommentare(text).matchAll(/\\bibitem\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g)) liste.push({ schluessel: m[1], titel: '', autor: '', jahr: '' })
    if (!/\.bib$/i.test(pfad)) continue
    for (const m of text.matchAll(/^[ \t]*@(\w+)\s*[{(]\s*([^,\s}]+)\s*,([\s\S]*?)(?=^[ \t]*@\w+\s*[{(]|$(?![\s\S]))/gm)) {
      if (/^(string|comment|preamble)$/i.test(m[1])) continue
      const feld = (name: string) => {
        const auf = new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*`, 'i').exec(m[3])
        if (!auf) return ''
        const ab = m[3].slice(auf.index + auf[0].length)
        if (ab[0] !== '{') return saeubern(/^"([^"]*)"|^([^,\n}]+)/.exec(ab)?.slice(1).find((t) => t !== undefined) ?? '')
        let tiefe = 0, i = 0
        do { if (ab[i] === '{') tiefe++; else if (ab[i] === '}') tiefe-- } while (++i < ab.length && tiefe)
        return saeubern(ab.slice(1, i - 1))
      }
      liste.push({ schluessel: m[2], titel: feld('title'), autor: feld('author') || feld('editor'), jahr: feld('year') || feld('date').slice(0, 4) })
    }
  }
  return liste
}

/** Umgebungen, deren Inhalt kein Fließtext ist. */
const KEIN_TEXT = 'equation|align|gather|multline|eqnarray|displaymath|math|tikzpicture|axis|tabular|tabularx|longtable|lstlisting|verbatim|minted|thebibliography|filecontents'
/** Befehle, deren Argumente nicht im Text stehen. */
const OHNE_ARGUMENT = 'label|ref|eqref|autoref|cref|Cref|pageref|cite\\w*|parencite|textcite|footcite|autocite|usepackage|documentclass|includegraphics|input|include|subfile|bibliography\\w*|addbibresource|printbibliography|begin|end|url|vspace|hspace|setlength|newcommand|renewcommand|pagestyle|thispagestyle|definecolor|color|hypersetup'

/** Wörter einer LaTeX-Datei, ungefähr. */
export function woerter(text: string): number {
  let t = ohneKommentare(text)
  const anfang = t.indexOf('\\begin{document}')
  if (anfang >= 0) t = t.slice(anfang).split('\\end{document}')[0]
  t = t
    .replace(new RegExp(`\\\\begin\\{(${KEIN_TEXT})(\\*?)\\}[^]*?\\\\end\\{\\1\\2\\}`, 'g'), ' ')
    .replace(/\$\$[^]*?\$\$|\\\[[^]*?\\\]|\\\([^]*?\\\)|(?<!\\)\$[^$]*\$/g, ' ')
    .replace(new RegExp(`\\\\(${OHNE_ARGUMENT})\\*?(\\s*\\[[^\\]]*\\])*(\\s*\\{[^{}]*\\})*`, 'g'), ' ')
    .replace(/\\[a-zA-Z@]+\*?(\[[^\]]*\])?|\\./g, ' ')
  return t.match(/\p{L}[\p{L}\p{M}\d'’-]*/gu)?.length ?? 0
}
