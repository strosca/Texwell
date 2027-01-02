import { expect, test } from 'vitest'
import { echt, hatMarken, zerlegen } from './marken'

test('trennt Platzhalter und echte Angabe', () => {
  const t = 'Von \uE000PrivatAA\uE001Erika Muster\uE002.'
  expect(zerlegen(t)).toEqual(['Von ', { platz: 'PrivatAA', echt: 'Erika Muster' }, '.'])
  expect(echt(t)).toBe('Von Erika Muster.')
  expect([hatMarken(t), hatMarken('Von')]).toEqual([true, false])
  expect(zerlegen('ohne')).toEqual(['ohne'])
})
