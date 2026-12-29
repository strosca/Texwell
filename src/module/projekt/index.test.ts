import { expect, test } from 'vitest'
import { suchen } from '../suche/suchen'
import { engineRaten, hauptdateiRaten, labels, quellen, woerter } from './index'

const D = '\\documentclass{article}\n\\begin{document}\nx\n\\end{document}'
test('Hauptdatei: oben im Projekt, main gewinnt, Kommentare und standalone zählen nicht', () => {
  expect(hauptdateiRaten([{ pfad: 'bilder/plot.tex', text: D.replace('article', 'standalone') }, { pfad: 'text/arbeit.tex', text: D }])).toBe('text/arbeit.tex')
  expect(hauptdateiRaten([{ pfad: 'a.tex', text: D }, { pfad: 'main.tex', text: D }, { pfad: 'alt/main.tex', text: D }])).toBe('main.tex')
  expect(hauptdateiRaten([{ pfad: 'a.tex', text: '% ' + D.split('\n')[0] }, { pfad: 'b.bib', text: D }])).toBeNull()
})

test('Engine: Wunsch im Kommentar, sonst nach Paketen', () => {
  expect(engineRaten('% !TeX program = lualatex\n' + D)).toBe('lualatex')
  expect(engineRaten('\\usepackage[x]{fontspec}')).toBe('xelatex')
  expect(engineRaten('% \\usepackage{fontspec}\n' + D)).toBe('pdflatex')
})

test('Labels und Quellen', () => {
  expect(labels([{ pfad: 'a.tex', text: '\\label{sec:ü} % \\label{weg}\n\\begin{lstlisting}[label=code:a]' }]).map((l) => l.name)).toEqual(['sec:ü', 'code:a'])
  const bib = '@string{x = "y"}\n@book{müller2020,\n  author = {M{\\"u}ller, Jörg and Meier, A.},\n  title = "Über {Öfen}",\n  year = 2020\n}\n  @article{b, title={A {B} C}, date={2021-03-01}, subtitle={nein}}'
  expect(quellen([{ pfad: 'l.bib', text: bib }])).toEqual([
    { schluessel: 'müller2020', autor: 'Muller, Jörg and Meier, A.', titel: 'Über Öfen', jahr: '2020' },
    { schluessel: 'b', autor: '', titel: 'A B C', jahr: '2021' },
  ])
})

test('Suche im Projekt', () => {
  const t = [{ pfad: 'a.tex', text: 'Größe\ngröße (x) und Größe' }]
  expect(suchen(t, 'GRÖSSE', { gross: false, regex: false })).toEqual([])
  expect(suchen(t, 'GRÖßE', { gross: false, regex: false }).map((x) => [x.zeile, x.von])).toEqual([[1, 0], [2, 0], [2, 14]])
  expect(suchen(t, 'Größe', { gross: true, regex: false })).toHaveLength(2)
  expect(suchen(t, '(x)', { gross: false, regex: false })[0]).toMatchObject({ zeile: 2, von: 6, bis: 9 })
  expect(suchen(t, '^gr.*e$', { gross: false, regex: true })).toHaveLength(2)
  expect(() => suchen(t, '(', { gross: false, regex: true })).toThrow()
})

test('Wörter ohne Befehle, Formeln und Kommentare', () => {
  expect(woerter('\\documentclass{article}\n\\usepackage{abc}\n\\begin{document}\n\\section{Zwei Wörter} Das ist \\emph{wichtig}, siehe~\\ref{fig:a} und \\cite[S. 3]{b}. % weg damit\n$a + b$ \\[ x \\] \\begin{equation*} y \\end{equation*} Öl-Preis\n\\end{document} danach')).toBe(8)
})
