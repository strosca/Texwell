import { expect, it } from 'vitest'
import { fehlertext, stelle } from './einfuegen'
import { kurz, sicherungMelden, type Eintrag } from './verlauf'

it('nennt bei einer Auswahl Datei und Zeilen', () => {
  expect(stelle('kapitel/a.tex', 3, 3, 'x')).toEqual({ name: 'a.tex:3', text: 'Markierte Stelle in kapitel/a.tex, Zeile 3:\n```\nx\n```' })
  const s = stelle('a.tex', 3, 5, 'vor\n```\nnach')
  expect(s.name).toBe('a.tex:3–5')
  expect(s.text).toContain('Zeilen 3 bis 5:\n````\nvor')
})

it('beschreibt Fehler mit Ort und Original', () => {
  const p = { art: 'fehler' as const, text: 'Unbekannter Befehl', original: 'Undefined control sequence', pfad: 'k/a.tex', zeile: 7 }
  expect(fehlertext([p])).toEqual({ name: 'Fehler a.tex:7', text: 'Beim Kompilieren gemeldet:\n- Fehler (k/a.tex, Zeile 7): Unbekannter Befehl [Undefined control sequence]' })
  expect(fehlertext([p, { art: 'warnung', text: 'W', original: '' }]).name).toBe('2 Meldungen')
})

it('meldet den gesicherten Stand vor der ersten neuen Änderung', () => {
  const w = (id: string, name: string): Eintrag => ({ art: 'werkzeug', id, name, eingabe: {}, ergebnis: null, fehler: false })
  const alt = [w('1', 'Edit')]
  expect(sicherungMelden(alt, [...alt, w('2', 'Read')], 5)).toHaveLength(2)
  expect(sicherungMelden(alt, [...alt, w('2', 'Read'), w('3', 'Write'), w('4', 'Edit')], 5).map((e) => e.art)).toEqual(['werkzeug', 'werkzeug', 'gesichert', 'werkzeug', 'werkzeug'])
})

it('kürzt Nachrichten für die Historie', () => {
  expect(kurz('  eins\nzwei')).toBe('eins')
  expect(kurz('x'.repeat(80))).toBe(`${'x'.repeat(60)}…`)
  expect(kurz('')).toBe('ohne Text')
})
