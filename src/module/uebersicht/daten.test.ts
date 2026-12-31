import { expect, test } from 'vitest'
import { groesse, lesen, wann } from './daten'

test('Hauptdatei, Wörter und Titel ohne das Projekt zu öffnen', () => {
  const texte = [
    { pfad: 'main.tex', text: '\\documentclass{article}\n% \\title{alt}\n\\title{Öl \\& {\\LaTeX} \\\\ im Test}\n\\begin{document}\nZwei Wörter\n\\input{a}\n\\end{document}' },
    { pfad: 'a.tex', text: 'Drittes' }, { pfad: 'fremd.tex', text: 'zählt nicht mit' },
  ]
  expect(lesen(texte, null)).toEqual({ haupt: 'main.tex', woerter: 3, titel: 'Öl & im Test' })
  expect(lesen(texte, 'weg.tex').haupt).toBe('main.tex')
  expect(lesen([], null).haupt).toBeNull()
  expect(lesen([{ pfad: 'main.tex', text: '\\documentclass{a}\\newcommand{\\titel}{Mein {T}itel}\\title{\\titel}\\begin{document}\\end{document}' }], null).titel).toBe('Mein Titel')
})

test('Zeit und Größe lesbar', () => {
  const jetzt = new Date(2026, 11, 31, 9, 0)
  expect(wann(new Date(2026, 11, 31, 8, 5).getTime(), jetzt)).toBe('heute, 08:05')
  expect(wann(new Date(2026, 11, 30, 23, 59).getTime(), jetzt)).toBe('gestern, 23:59')
  expect(wann(new Date(2026, 2, 1, 12, 0).getTime(), jetzt)).toBe('1. März 2026, 12:00')
  expect([groesse(10), groesse(2_621_440)]).toEqual(['1 KB', '2,5 MB'])
})
