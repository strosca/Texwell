import { expect, test } from 'vitest'
import { ersetzenIn, suchen } from './suchen'

const art = { gross: false, regex: false }

test('ersetzt genau das, was die Suche findet', () => {
  const text = 'Die Welle\ndie Welle, $1 die\n'
  expect(ersetzenIn(text, 'die', 'eine', art)).toEqual({ text: 'eine Welle\neine Welle, $1 eine\n', zahl: 3 })
  expect(suchen([{ pfad: 'a', text }], 'die', art)).toHaveLength(3)
  expect(ersetzenIn(text, 'Die', 'x', { ...art, gross: true }).zahl).toBe(1)
})

test('Sonderzeichen gelten nur beim Regex', () => {
  expect(ersetzenIn('\\cite{a} $1', '\\cite{', '$1$&', art).text).toBe('$1$&a} $1')
  expect(ersetzenIn('\\cite{a} \\cite{b}', '\\\\cite\\{(\\w)\\}', '\\parencite{$1}', { ...art, regex: true })).toEqual({ text: '\\parencite{a} \\parencite{b}', zahl: 2 })
  // ^ und $ gelten wie bei der Suche für jede Zeile, leere Treffer zählen nicht.
  expect(ersetzenIn('a\na', '^a$', 'b', { ...art, regex: true }).text).toBe('b\nb')
  expect(ersetzenIn('abc', 'x*', '-', { ...art, regex: true })).toEqual({ text: 'abc', zahl: 0 })
})
