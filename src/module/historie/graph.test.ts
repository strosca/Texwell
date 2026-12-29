import { expect, test } from 'vitest'
import { graph } from './graph'

const k = (...paare: [number, number | null][]) => paare.map(([id, eltern]) => ({ id, eltern }))

test('eine gerade Linie braucht nur eine Spur', () => {
  const g = graph(k([3, 2], [2, 1], [1, null]), 3)
  expect(g.spuren).toEqual([0, 0, 0])
  expect(g.kanten).toHaveLength(2)
  expect(g.breite).toBe(1)
})

test('nach dem Zurückgehen liegt die verlassene Linie daneben', () => {
  // 1–2–3, zurück zu 1, dort weiter mit 4.
  const g = graph(k([4, 1], [3, 2], [2, 1], [1, null]), 4)
  expect(g.spuren).toEqual([0, 1, 1, 0])
  expect(g.kanten).toContainEqual({ von: 2, bis: 3, spur: 1, ziel: 0 })
})

test('gleich nach dem Zurückgehen ist der alte Stand die Hauptlinie', () => {
  expect(graph(k([3, 2], [2, 1], [1, null]), 1).spuren).toEqual([1, 1, 0])
})

test('mehrere Äste teilen sich keine Spur, freie Spuren werden wieder benutzt', () => {
  // Zwei Äste von 1, dazu einer von 5, der erst beginnt, wenn die anderen vorbei sind.
  const g = graph(k([9, 5], [8, 5], [5, 1], [4, 1], [3, 1], [2, 1], [1, null]), 9)
  expect(g.spuren).toEqual([0, 1, 0, 1, 2, 3, 0])
})

test('ein gelöschter Vorgänger stört nicht', () => {
  expect(graph(k([3, 99], [2, null]), 3)).toEqual({ spuren: [0, 1], kanten: [], breite: 2 })
})

test('beim Zusammenführen läuft der zweite Ast in einer eigenen Spur', () => {
  // 1, danach getrennt 2 (hier) und 3 (GitHub), 4 führt beide zusammen.
  const g = graph([{ id: 4, eltern: 2, weitere: [3] }, { id: 3, eltern: 1 }, { id: 2, eltern: 1 }, { id: 1, eltern: null }], 4)
  expect(g.spuren).toEqual([0, 1, 0, 0])
  expect(g.kanten).toContainEqual({ von: 0, bis: 1, spur: 0, ziel: 1, frueh: true })
  expect(g.kanten).toContainEqual({ von: 1, bis: 3, spur: 1, ziel: 0 })
})
