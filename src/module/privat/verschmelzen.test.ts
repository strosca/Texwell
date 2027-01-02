import { expect, test } from 'vitest'
import { verschmelzen } from './verschmelzen'

const basis = 'a\nb\nc\nd\ne\nf\n'

test('Änderungen an verschiedenen Stellen passen zusammen', () => {
  expect(verschmelzen(basis, 'A\nb\nc\nd\ne\nf\n', 'a\nb\nc\nd\nE\nf\nneu\n')).toBe('A\nb\nc\nd\nE\nf\nneu\n')
  expect(verschmelzen(basis, 'a\nb\nd\ne\nf\n', 'a\nb\nc\nd\ne\nx\nf\n')).toBe('a\nb\nd\ne\nx\nf\n')
})
test('dieselbe Änderung auf beiden Seiten zählt einmal', () => {
  expect(verschmelzen(basis, 'a\nB\nc\nd\ne\nf\n', 'a\nB\nc\nd\ne\nF\n')).toBe('a\nB\nc\nd\ne\nF\n')
  expect(verschmelzen(basis, basis, 'neu')).toBe('neu')
  expect(verschmelzen(basis, 'mein', basis)).toBe('mein')
})
test('an derselben Stelle wird nicht geraten', () => {
  const meins = 'A\nb\nvon mir\nd\ne\nf\n', seins = 'a\nb\nvon Claude\nd\ne\nF\n'
  expect(verschmelzen(basis, meins, seins)).toBe(null)
  expect(verschmelzen(basis, meins, seins, true)).toBe('A\nb\nvon Claude\nd\ne\nF\n')
  expect(verschmelzen('', 'x', 'y')).toBe(null)
})
