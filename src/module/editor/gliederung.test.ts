import { expect, test } from 'vitest'
import { gliederung } from './gliederung'

test('Überschriften mit Tiefe, ohne Kommentare und Befehle', () => {
  const text = '% \\section{weg}\n\\chapter{Größe}\n\\section*[kurz]{Die \\textbf{Übung} zu $x$}\n50\\% \\subsection{A~B}\n\\sectionmark{nein}'
  expect(gliederung('a.tex', [{ pfad: 'a.tex', text }]).punkte).toEqual([
    { titel: 'Größe', tiefe: 0, zeile: 2, pfad: 'a.tex' },
    { titel: 'Die Übung zu $x$', tiefe: 1, zeile: 3, pfad: 'a.tex' },
    { titel: 'A B', tiefe: 2, zeile: 4, pfad: 'a.tex' },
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
