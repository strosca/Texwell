import { expect, test } from 'vitest'
import { passende } from './vorschlaege'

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
