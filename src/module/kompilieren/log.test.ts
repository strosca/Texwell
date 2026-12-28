import { expect, test } from 'vitest'
import { auswerten, projektpfad } from './log'

const P = 'C:\\Prüfung Öko\\Arbeit'
const lesen = (log: string, blg = '', haupt = 'main.tex') => auswerten(log, blg, P, haupt)

test('Fehler mit Datei und Zeile, auf Deutsch', () => {
  const [a, b, c] = lesen(String.raw`(./main.tex (./Kapitel ü/Einführung.tex
./Kapitel ü/Einführung.tex:2: Undefined control sequence.
l.2 Text \gibtsnicht
                     und mehr
The control sequence at the end of the top line

./main.tex:9: LaTeX Error: \begin{itemize} on input line 5 ended by \end{document}.

See the LaTeX manual or LaTeX Companion for explanation.
l.9 \end{document}

./main.tex:3: LaTeX Error: File ${'`'}bild.png' not found.
l.3 x
`)
  expect(a).toMatchObject({ art: 'fehler', pfad: 'Kapitel ü/Einführung.tex', zeile: 2, text: 'Den Befehl \\gibtsnicht gibt es nicht. Tippfehler, oder fehlt ein Paket?' })
  expect(b).toMatchObject({ pfad: 'main.tex', zeile: 9, text: '\\begin{itemize} aus Zeile 5 wird mit \\end{document} geschlossen.' })
  expect(c.text).toBe('Die Datei „bild.png“ fehlt.')
})

test('Warnungen gehören zur gerade gelesenen Datei', () => {
  const log = String.raw`(./main.tex
(c:/texlive/2026/texmf-dist/tex/latex/base/article.cls
Document Class: article 2025/01/22 (v1.4n) Standard
(c:/texlive/2026/texmf-dist/tex/latex/base/size10.clo))
(./kapitel/a.tex

LaTeX Warning: Reference ${'`'}fig:x' on page 1 undefined on input line 12.

Overfull \hbox (28.45pt too wide) in paragraph at lines 4--5
[]\OT1/cmr/m/n/10 Wort (offene Klammer
Overfull \hbox (0.3pt too wide) in paragraph at lines 8--9
[]\OT1/cmr/m/n/10 Wort
) [1]

LaTeX Warning: Citation ${'`'}muster' on page 1 undefined on input line 20.


Package hyperref Warning: Token not allowed in a PDF string (Unicode):
(hyperref)                removing ${'`'}math shift' on input line 21.


LaTeX Warning: There were undefined references.

)`
  expect(lesen(log)).toEqual([
    expect.objectContaining({ art: 'warnung', pfad: 'kapitel/a.tex', zeile: 12, text: '\\ref{fig:x}: Dieses Label gibt es nicht.' }),
    expect.objectContaining({ art: 'warnung', pfad: 'main.tex', zeile: 20 }),
    expect.objectContaining({ art: 'warnung', pfad: 'main.tex', zeile: 21, text: "hyperref: Token not allowed in a PDF string (Unicode): removing `math shift'" }),
    expect.objectContaining({ art: 'hinweis', pfad: 'kapitel/a.tex', zeile: 4, text: 'Eine Zeile ragt 10,0 mm über den Rand.' }),
  ])
})

test('Pfade: Hauptdatei im Unterordner, absolute und fremde Pfade', () => {
  expect(projektpfad('./a.tex', P, 'text')).toBe('text/a.tex')
  expect(projektpfad('../bib/x.tex', P, 'text')).toBe('bib/x.tex')
  expect(projektpfad('c:/prüfung öko/arbeit/k/a.tex', P, '')).toBe('k/a.tex')
  expect(projektpfad('c:/texlive/2026/x.sty', P, '')).toBeUndefined()
  expect(projektpfad('.texwell/main.aux', P, '')).toBeUndefined()
})

test('Meldungen von BibTeX und Biber', () => {
  const texte = lesen('', "INFO - x\nERROR - Cannot find 'lit.bib'!\nWARN - I didn't find a database entry for 'a' (section 0)\n").map((p) => p.text)
  expect(texte).toEqual(['Die Literaturdatei „lit.bib“ fehlt.'])
  expect(lesen('', 'White space in argument---line 2 of file main.aux\n')[0].text).toContain('\\input')
})
