import { expect, test } from 'vitest'
import { befehle, verweisBei, ziel } from './verweise'

const texte = [
  { pfad: 'kopf.tex', text: '% \\newcommand{\\weg}{x}\n\\newcommand{\\Betreuer}{Prof. Klug}\n\\newcommand*{\\bild}[2][8cm]{\\includegraphics[width=#1]{#2}}\n\\def\\paar#1#2{(#1, #2)}\n\\DeclareMathOperator{\\rang}{rang}\n\\NewDocumentCommand{\\teil}{s O{x} m m}{\\section{#3}}\n\\let\\alt\\neu' },
  { pfad: 'a.tex', text: '\\section{A}\\label{sec:a} \\Betreuer\n\\begin{lstlisting}[label=lst:b, x]\n% \\label{sec:c}\n\\label{sec:c}' },
  { pfad: 'q.bib', text: '@string{x = "y"}\n@book{meier20,\n title={A}}\n  @article{huber21, title={B}}' },
]

test('Eigene Befehle mit Argumenten und Stelle', () => {
  expect(befehle(texte).map((b) => [b.name, b.zahl, b.freiwillig, b.inhalt])).toEqual([
    ['Betreuer', 0, 0, 'Prof. Klug'], ['bild', 1, 1, '\\includegraphics[width=#1]{#2}'], ['paar', 2, 0, '(#1, #2)'], ['rang', 0, 0, 'rang'], ['teil', 2, 2, '\\section{#3}'], ['alt', 0, 0, ''],
  ])
  expect(befehle(texte)[0]).toMatchObject({ pfad: 'kopf.tex', zeile: 2, von: 12, bis: 21 })
})

test('Was unter der Maus liegt und wohin es führt', () => {
  const z = 'Siehe \\cref{sec:a, sec:c} von \\Betreuer{} \\citep[S. 3]{meier20,huber21} % \\Betreuer'
  const bei = (wort: string, ab = 0) => verweisBei(z, z.indexOf(wort, ab) + 2)
  expect(bei('sec:c')).toMatchObject({ art: 'label', name: 'sec:c' })
  expect(bei('\\Betreuer')).toMatchObject({ art: 'befehl', name: 'Betreuer' })
  expect(bei('huber')).toMatchObject({ art: 'quelle', name: 'huber21' })
  expect(bei('von')).toBeNull()
  expect(bei('\\Betreuer', z.indexOf('%'))).toBeNull()
  expect(ziel(bei('\\Betreuer')!, texte)).toMatchObject({ pfad: 'kopf.tex', zeile: 2 })
  expect(ziel(bei('sec:c')!, texte)).toEqual({ pfad: 'a.tex', zeile: 4, von: 7, bis: 12 })
  expect(ziel({ art: 'label', name: 'lst:b', von: 0, bis: 0 }, texte)).toMatchObject({ pfad: 'a.tex', zeile: 2 })
  expect(ziel(bei('huber')!, texte)).toEqual({ pfad: 'q.bib', zeile: 4, von: 11, bis: 18 })
  expect(ziel({ art: 'befehl', name: 'section', von: 0, bis: 0 }, texte)).toBeNull()
})
