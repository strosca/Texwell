import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const platte = vi.hoisted(() => ({ dateien: {} as Record<string, string>, entwuerfe: {} as Record<string, string>, panne: '', bremse: null as Promise<void> | null }))
vi.mock('../../gemeinsam/rust', () => ({
  rust: {
    lesen: async (_: string, p: string) => ({ text: platte.dateien[p], stand: platte.dateien[p], format: { crlf: false, bom: false } }),
    stand: async (_: string, p: string) => platte.dateien[p] ?? null,
    schreiben: async (_: string, p: string, text: string, _f: unknown, erwartet: string | null) => {
      await platte.bremse
      if (platte.panne) throw platte.panne
      if (erwartet !== null && platte.dateien[p] !== erwartet) return { art: 'konflikt', geloescht: !(p in platte.dateien) }
      platte.dateien[p] = text
      return { art: 'ok', stand: text }
    },
    entwurfLesen: async (_: string, p: string) => platte.entwuerfe[p] ?? null,
    entwurfSichern: async (_: string, p: string, t: string) => void (platte.entwuerfe[p] = t),
    entwurfLoeschen: async (_: string, p: string) => void delete platte.entwuerfe[p],
  },
}))
import { autosaveSetzen, Dokument, dokumente, unterschied, useDokumente } from './dokumente'

const oeffnen = () => Dokument.oeffnen('C:\\P', 'a.tex')
const tippen = (d: Dokument, insert: string) => d.view.dispatch({ changes: { from: d.view.state.doc.length, insert } })
const zustand = () => useDokumente.getState().offen['a.tex'].zustand

beforeEach(() => {
  autosaveSetzen({ art: 'pause', sekunden: 1 })
  Object.assign(platte, { dateien: { 'a.tex': 'alt' }, entwuerfe: {}, panne: '', bremse: null })
})
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(dokumente().map((d) => d.schliessen(false)))
})

test('unterschied findet die kleinste Änderung', () => {
  expect(unterschied('abc', 'abc')).toBeNull()
  expect(unterschied('aaa', 'aa')).toEqual({ from: 2, to: 3, insert: '' })
  expect(unterschied('ein Hund bellt', 'ein Pudel bellt')).toEqual({ from: 4, to: 8, insert: 'Pudel' })
})

test('speichert eine Sekunde nach der letzten Eingabe', async () => {
  const d = await oeffnen()
  vi.useFakeTimers()
  tippen(d, '1')
  await vi.advanceTimersByTimeAsync(700)
  tippen(d, '2')
  await vi.advanceTimersByTimeAsync(700)
  expect(platte.dateien['a.tex']).toBe('alt')
  await vi.advanceTimersByTimeAsync(400)
  expect(platte.dateien['a.tex']).toBe('alt12')
  expect(zustand()).toBe('sauber')
})

test('Ohne Einstellung nach fünf Sekunden Pause, bis dahin liegt ein Entwurf bereit', async () => {
  const d = await oeffnen()
  autosaveSetzen(null)
  vi.useFakeTimers()
  tippen(d, '1')
  await vi.advanceTimersByTimeAsync(4500)
  expect([platte.dateien['a.tex'], platte.entwuerfe['a.tex']]).toEqual(['alt', 'alt1'])
  await vi.advanceTimersByTimeAsync(600)
  expect([platte.dateien['a.tex'], platte.entwuerfe['a.tex']]).toEqual(['alt1', undefined])
})

test('Im festen Takt speichert es auch beim Durchschreiben', async () => {
  const d = await oeffnen()
  autosaveSetzen({ art: 'takt', sekunden: 3 })
  vi.useFakeTimers()
  for (let i = 0; i < 7; i++) { tippen(d, String(i)); await vi.advanceTimersByTimeAsync(500) }
  expect(platte.dateien['a.tex']).toBe('alt012345')
  await vi.advanceTimersByTimeAsync(3000)
  expect(platte.dateien['a.tex']).toBe('alt0123456')
  expect(platte.entwuerfe).toEqual({})
})

test('Eingaben während des Speicherns gehen nicht verloren', async () => {
  const d = await oeffnen()
  let weiter = () => {}
  platte.bremse = new Promise((ok) => (weiter = ok))
  tippen(d, '1')
  const fertig = d.sichern()
  tippen(d, '2')
  weiter()
  await fertig
  expect(platte.dateien['a.tex']).toBe('alt12')
})

test('Konflikt überschreibt nichts und sichert einen Entwurf', async () => {
  const d = await oeffnen()
  tippen(d, ' meins')
  platte.dateien['a.tex'] = 'fremd'
  await d.sichern()
  expect(platte.dateien['a.tex']).toBe('fremd')
  expect(zustand()).toBe('konflikt')
  expect(platte.entwuerfe['a.tex']).toBe('alt meins')
  await d.meineBehalten()
  expect(platte.dateien['a.tex']).toBe('alt meins')
  expect(zustand()).toBe('sauber')
  expect(platte.entwuerfe).toEqual({})
})

test('lädt fremde Änderungen nur ohne eigene still nach', async () => {
  const d = await oeffnen()
  platte.dateien['a.tex'] = 'neu'
  await d.abgleichen()
  expect([d.text, zustand()]).toEqual(['neu', 'sauber'])
  tippen(d, '!')
  platte.dateien['a.tex'] = 'fremd'
  await d.abgleichen()
  expect([d.text, zustand()]).toEqual(['neu!', 'konflikt'])
})

test('gelöschte Datei wird nicht still neu angelegt', async () => {
  const d = await oeffnen()
  delete platte.dateien['a.tex']
  tippen(d, '1')
  await d.sichern()
  expect('a.tex' in platte.dateien).toBe(false)
  expect(zustand()).toBe('geloescht')
})

test('Schreibfehler: Entwurf sichern, später erneut versuchen, nach Neustart anbieten', async () => {
  const d = await oeffnen()
  vi.useFakeTimers()
  platte.panne = 'gesperrt'
  tippen(d, '1')
  await vi.advanceTimersByTimeAsync(1100)
  expect(zustand()).toBe('fehler')
  expect(platte.entwuerfe['a.tex']).toBe('alt1')
  await d.schliessen(false)
  vi.useRealTimers()
  platte.panne = ''
  const neu = await oeffnen()
  expect(useDokumente.getState().offen['a.tex'].entwurf).toBe(true)
  neu.entwurfUebernehmen()
  await neu.sichern()
  expect(platte.dateien['a.tex']).toBe('alt1')
  expect(platte.entwuerfe).toEqual({})
})

test('von Hand: Änderungen bleiben Entwurf, bis der Nutzer speichert', async () => {
  const d = await oeffnen()
  d.vonHand(true)
  vi.useFakeTimers()
  d.ersetzen('neu')
  await vi.advanceTimersByTimeAsync(1100)
  await d.sichern() // Kompilieren oder Fenster schließen
  expect([platte.dateien['a.tex'], platte.entwuerfe['a.tex'], zustand(), d.ungespeichert]).toEqual(['alt', 'neu', 'offen', true])
  d.rueckgaengig()
  await vi.advanceTimersByTimeAsync(0)
  expect([platte.entwuerfe['a.tex'], zustand(), d.ungespeichert]).toEqual([undefined, 'sauber', false])
  d.ersetzen('neuer')
  d.vonHand(false) // Ansicht gewechselt, Ungespeichertes bleibt ungespeichert
  await vi.advanceTimersByTimeAsync(1100)
  expect(platte.dateien['a.tex']).toBe('alt')
  await d.speichern()
  expect([platte.dateien['a.tex'], platte.entwuerfe['a.tex'], zustand()]).toEqual(['neuer', undefined, 'sauber'])
  tippen(d, '!')
  await vi.advanceTimersByTimeAsync(1100)
  expect(platte.dateien['a.tex']).toBe('neuer!')
})
