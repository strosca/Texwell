import { expect, test, vi } from 'vitest'
import { antwortLesen, entwerfen } from './claude'
import { rust } from '../../gemeinsam/rust'

test('Antwort von Claude: Gültiges zählt, Persönliches bleibt', () => {
  expect(antwortLesen('Gern:\n```json\n{"name":" Klar ","hinweis":"So.","angaben":{"groesse":12,"boese":1,"randOben":500}}\n```', { autor: 'Ich', schrift: 'times' }))
    .toEqual({ name: 'Klar', hinweis: 'So.', angaben: { groesse: 12, autor: 'Ich' } })
  expect(() => antwortLesen('Das geht nicht.', {})).toThrow()
  expect(() => antwortLesen('{"hinweis":"Womit?","angaben":{}}', {})).toThrow('Womit?')
})

test('Namen und Matrikelnummer gehen nicht an Claude', async () => {
  const ruf = vi.spyOn(rust, 'layoutEntwerfen').mockResolvedValue('')
  expect(await entwerfen('größer', { autor: 'Erika Geheim', matrikel: '4711', titel: 'T', betreuer: 'B', groesse: 11 })).toBeNull()
  const [anleitung, wunsch] = ruf.mock.calls[0]
  expect(wunsch).toContain('"groesse": 11')
  expect(anleitung + wunsch).not.toMatch(/Geheim|4711/)
})
