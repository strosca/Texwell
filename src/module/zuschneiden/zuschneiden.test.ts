import { expect, test } from 'vitest'
import { aufloesungUebernehmen, inPunkten } from './bild'
import { ordnen, schieben, seiteDanach } from './schnitt'

test('Rahmen bleibt auf dem Blatt und behält beim Schieben seine Größe', () => {
  expect(ordnen([0.8, 1.2, -0.1, 0.5])).toEqual([0, 0.5, 0.8, 1])
  expect(schieben([0.1, 0.1, 0.4, 0.3], 5, -5)).toEqual([0.7, 0, 1, 0.2])
})

test('Seite nach dem Weglassen', () => {
  expect(seiteDanach(5, [1, 3, 7])).toBe(3)
  expect(seiteDanach(3, [1, 3])).toBe(2)
})

test('Bildpunkte sind ganz und nie leer', () => {
  expect(inPunkten([0.1, 0.2, 0.3, 0.6], 1000, 500)).toEqual([100, 100, 200, 200])
  expect(inPunkten([0.9999, 0, 1, 1], 10, 10)).toEqual([9, 0, 1, 10])
})

test('Auflösung kommt mit, bei PNG und JPEG', () => {
  const abschnitt = (art: string, daten: number[]) => [0, 0, 0, daten.length, ...[...art].map((z) => z.charCodeAt(0)), ...daten, 1, 2, 3, 4]
  const png = (...mehr: number[][]) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...abschnitt('IHDR', Array(13).fill(7)), ...mehr.flat(), ...abschnitt('IDAT', [9])])
  const phys = abschnitt('pHYs', [0, 0, 46, 35, 0, 0, 46, 35, 1])
  expect(aufloesungUebernehmen(png(abschnitt('gAMA', [1]), phys), png())).toEqual(png(phys))
  expect(aufloesungUebernehmen(png(), png())).toEqual(png())
  const jpeg = (dpi: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0])
  expect(aufloesungUebernehmen(jpeg(300), jpeg(96))).toEqual(jpeg(300))
  expect(aufloesungUebernehmen(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]), jpeg(96))).toEqual(jpeg(72))
})
