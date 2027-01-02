import { expect, test } from 'vitest'
import { befehle } from './verweise'
import { dahinter, eigeneBefehle, passende } from './vorschlaege'

test('Eigene Befehle als Vorschlag, und was hinter ihren Argumenten steckt', () => {
  const eigene = befehle([{ pfad: 'a.tex', text: '\\newcommand{\\Betreuer}{Prof. Klug}\\newcommand{\\bild}[3][1cm]{\\includegraphics[width=#1]{#2}\\caption{#3}}\\newcommand{\\in@tern}{x}' }])
  expect(eigeneBefehle(eigene).map((b) => [b.label, b.detail, typeof b.apply])).toEqual([['\\Betreuer', 'Prof. Klug', 'undefined'], ['\\bild', expect.any(String), 'function']])
  expect(dahinter('Text \\bild[2cm]{bilder/a', eigene)).toBe('\\includegraphics[width=#1]{bilder/a')
  expect(dahinter('\\bild{a}{b', eigene)).toMatch(/\\caption\{b$/)
  expect(dahinter('\\fremd{a', eigene)).toBeNull()
})

const liste = [
  { label: 'schneider2020', suche: 'schneider2020 Schneider, Anna Wärme in dünnen Schichten 2020' },
  { label: 'carslaw1959', suche: 'carslaw1959 Carslaw, H. S. Conduction of Heat in Solids 1959' },
  { label: 'heat', suche: 'heat Groß, Karl Einführung 1999' },
]
const namen = (getippt: string) => passende(liste, getippt).map((q) => q.label)

test('Quellen nach Autor, Titel und Jahr finden', () => {
  expect(namen('')).toHaveLength(3)
  expect(namen('heat')).toEqual(['heat', 'carslaw1959'])
  expect(namen('conduction 1959')).toEqual(['carslaw1959'])
  expect(namen('warme schneider')).toEqual(['schneider2020'])
  expect(namen('GROSS')).toEqual(['heat'])
  expect(namen('gibtsnicht')).toEqual([])
})
