import { expect, test } from 'vitest'
import { gliederung } from './gliederung'

test('Überschriften mit Tiefe, ohne Kommentare und Befehle', () => {
  const text = '% \\section{weg}\n\\chapter{Größe}\n\\section*[kurz]{Die \\textbf{Übung} zu $x$}\n50\\% \\subsection{A~B}\n\\sectionmark{nein}'
  expect(gliederung('a.tex', [{ pfad: 'a.tex', text }]).punkte).toEqual([
    { titel: 'Größe', tiefe: 0, zeile: 2, pfad: 'a.tex', nummer: '1' },
    { titel: 'Die Übung zu $x$', tiefe: 1, zeile: 3, pfad: 'a.tex', nummer: '' },
    { titel: 'A B', tiefe: 2, zeile: 4, pfad: 'a.tex', nummer: '1.0.1' },
  ])
  expect(gliederung('fehlt.tex', []).punkte).toEqual([])
})

test('Eingebundene Dateien stehen an ihrer Stelle, auch verschachtelt und im Kreis', () => {
  const texte = [
    { pfad: 'main.tex', text: '\\part{Vorn}\n\\input{kapitel/a} \\include{Kapitel/b.tex}\n%\\input{kapitel/weg}\n\\input{fehlt}\n\\import{teile/}{c}\n\\chapter{Schluss}' },
    { pfad: 'kapitel/a.tex', text: '\\chapter{A}\n\\input{kapitel/innen}\n\\section{A2}' },
    { pfad: 'kapitel/innen.tex', text: '\\section{Innen}\\input{main}' },
    { pfad: 'kapitel/b.tex', text: '\\chapter{B}' },
    { pfad: 'kapitel/weg.tex', text: '\\chapter{Weg}' },
    { pfad: 'teile/c.tex', text: '\n\\chapter{C}' },
  ]
  const { punkte, dateien } = gliederung('main.tex', texte)
  expect(punkte.map((p) => `${p.tiefe} ${p.titel} ${p.pfad}:${p.zeile}`)).toEqual([
    '0 Vorn main.tex:1', '1 A kapitel/a.tex:1', '2 Innen kapitel/innen.tex:1', '2 A2 kapitel/a.tex:3', '1 B kapitel/b.tex:1', '1 C teile/c.tex:2', '1 Schluss main.tex:6',
  ])
  expect(dateien.has('kapitel/weg.tex')).toBe(false)
})

const nummern = (text: string) => gliederung('a.tex', [{ pfad: 'a.tex', text }]).punkte.map((p) => `${p.nummer} ${p.titel}`.trim())
test('Nummern wie im PDF', () => {
  expect(nummern('\\frontmatter\n\\chapter{Vorwort}\n\\mainmatter\n\\part{T}\n\\chapter{A}\n\\section{B}\n\\subsection{C}\n\\subsubsection{D}\n\\section*{E}\n\\section{F}\n\\part{U}\n\\chapter{G}\n\\section{H}\n\\addchap{I}\n\\appendix\n\\chapter{J}\n\\section{K}'))
    .toEqual(['Vorwort', 'I T', '1 A', '1.1 B', '1.1.1 C', 'D', 'E', '1.2 F', 'II U', '2 G', '2.1 H', 'I', 'A J', 'A.1 K'])
  expect(nummern('\\section{A}\n\\subsubsection{B}\n\\paragraph{C}\n\\appendix\n\\section{D}\n\\subsection{E}')).toEqual(['1 A', '1.0.1 B', 'C', 'A D', 'A.1 E'])
  expect(nummern('\\newcommand{\\x}[1]{\\section{#1}}\n\\setcounter{secnumdepth}{3}\n\\setcounter{chapter}{4}\n\\renewcommand{\\thesection}{\\Roman{section}}\n\\chapter{A}\n\\section{B}\n\\subsection{C}\n\\subsubsection{D}')).toEqual(['5 A', 'I B', 'I.1 C', 'I.1.1 D'])
  expect(nummern('\\counterwithout{section}{chapter}\n\\chapter{A}\n\\section{B}\n\\chapter{C}\n\\section{D}')).toEqual(['1 A', '1 B', '2 C', '2 D'])
  expect(nummern('\\section{A}\n\\begin{comment}\n\\section{B}\n\\end{comment}\n\\iffalse \\section{C}\\fi\n\\section{D}')).toEqual(['1 A', '2 D'])
  // Eigene Befehle, ihr Inhalt zählt erst beim Aufruf.
  expect(nummern('\\newcommand{\\mychapter}[1]{%\n\\refstepcounter{chapter}\\setcounter{section}{7}\n\\addcontentsline{toc}{chapter}{\\numberline{\\thechapter}#1}}\n\\newcommand{\\anhang}{\\appendix}\n\\newcommand{\\ohne}[1]{\\markboth{#1}{}}\n\\ohne{V}\n\\mychapter{A}\n\\section{B}\n\\mychapter{C}\n\\section{D}\n\\subsection{E}')).toEqual(['V', '1 A', '1.1 B', '2 C', '2.1 D', '2.1.1 E'])
})
