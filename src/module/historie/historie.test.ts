import { expect, test } from 'vitest'
import { faellig, wann } from './historie'

const min = 60_000

test('ein Stand entsteht nach einer Pause oder nach langem Schreiben', () => {
  const t = 1_000 * min
  expect(faellig(t, 0, 0)).toBe(false)
  expect(faellig(t, t - 10 * min, t - min)).toBe(false)
  expect(faellig(t, t - 10 * min, t - 5 * min)).toBe(true)
  expect(faellig(t, t - 20 * min, t - 1)).toBe(true)
})

test('Zeitangaben', () => {
  const jetzt = new Date(2026, 0, 1, 12).getTime()
  expect(wann(new Date(2026, 0, 1, 9, 5).getTime(), jetzt)).toBe('heute 09:05')
  expect(wann(new Date(2025, 11, 31, 9, 5).getTime(), jetzt)).toBe('gestern 09:05')
  expect(wann(new Date(2025, 11, 3, 9, 5).getTime(), jetzt)).toMatch(/3\. Dez.* 2025, 09:05/)
})
