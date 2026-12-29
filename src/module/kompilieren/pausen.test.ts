import { expect, test } from 'vitest'
import { GEDULD, halbfertig, pause } from './pausen'

const bei = (t: string) => halbfertig(t.replace('|', ''), t.indexOf('|'))

test('Erkennt, was noch nicht fertig ist', () => {
  expect(bei('Ein Satz.| Mehr.')).toBe('')
  expect(bei('Siehe \\ref{|}.')).toContain('Argument')
  expect(bei('Siehe \\ref{a|}.')).toBe('')
  expect(bei('5 \\$ und $x| gilt\n\nNeu $y$')).toContain('Formel')
  expect(bei('Früher $x\n\nHier| ist alles gut.')).toBe('')
  expect(bei('$x$ % kostet 5$\n|')).toBe('')
  expect(bei('\\textbf{wichtig|\n\nText')).not.toBe('')
  expect(bei('\\begin{align}\na|\n\n\\section{B}\n')).toBe('„\\begin{align}“ wird nicht geschlossen.')
})

test('Die Meldung bleibt gleich, wenn sich Zeilen verschieben', () => {
  const t = '\\begin{a}\n\\begin{b}\n\\end{a}\n|'
  expect(bei(t)).toBe(bei('\n\n' + t))
})

test('Lange Läufe warten länger', () => {
  const s = { schreibt: true, offen: false }
  expect([500, 5000, 60000].map((d) => pause(d, s))).toEqual([1500, 2500, 4000])
  expect(pause(60000, { schreibt: false, offen: false })).toBeLessThan(1000)
  expect(pause(500, { schreibt: true, offen: true })).toBe(GEDULD)
})
