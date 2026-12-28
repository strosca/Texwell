import { expect, test } from 'vitest'
import { gliederung } from './gliederung'

test('Überschriften mit Tiefe, ohne Kommentare und Befehle', () => {
  const text = '% \\section{weg}\n\\chapter{Größe}\n\\section*[kurz]{Die \\textbf{Übung} zu $x$}\n50\\% \\subsection{A~B}\n\\sectionmark{nein}'
  expect(gliederung(text)).toEqual([
    { titel: 'Größe', tiefe: 0, zeile: 2 },
    { titel: 'Die Übung zu $x$', tiefe: 1, zeile: 3 },
    { titel: 'A B', tiefe: 2, zeile: 4 },
  ])
  expect(gliederung('')).toEqual([])
})
