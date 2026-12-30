import { expect, test } from 'vitest'
import { VERBRAUCH, LEER, beschreiben, erlauben, lesen, relativ, vergleich, type Verlauf } from './verlauf'

const spielen = (zeilen: object[], v: Verlauf = LEER) => zeilen.reduce(lesen, v)
const delta = (text: string) => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })
const start = { type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text', text: '' } } }

test('Text erscheint Stück für Stück und steht am Ende nur einmal da', () => {
  const halb = spielen([{ type: 'system', subtype: 'init', session_id: 's1', permissionMode: 'default' }, start, delta('Hal'), delta('lo')])
  expect(halb).toMatchObject({ laeuft: true, sitzung: 's1', eintraege: [{ art: 'text', text: 'Hallo', offen: true }] })
  const ganz = spielen([{ type: 'assistant', message: { model: 'claude-x', content: [{ type: 'text', text: 'Hallo!' }] } }, { type: 'result', result: 'Hallo!', session_id: 's1' }], halb)
  expect(ganz).toMatchObject({ laeuft: false, modell: 'claude-x', eintraege: [{ art: 'text', text: 'Hallo!', offen: false }] })
  expect(ganz.eintraege).toHaveLength(1)
})

test('Werkzeug, Freigabe, Ergebnis, Abbruch', () => {
  const werkzeug = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: 'C:\\P\\a.tex' } }] } }
  const anfrage = { type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: { a: 1 }, permission_suggestions: [{ type: 'addRules', destination: 'localSettings' }] } }
  const offen = spielen([werkzeug, anfrage])
  expect(offen.anfragen).toHaveLength(1)
  expect(erlauben(offen.anfragen[0], undefined, true)).toEqual({ behavior: 'allow', updatedInput: { a: 1 }, updatedPermissions: [{ type: 'addRules', destination: 'session' }] })
  expect(erlauben(offen.anfragen[0])).toEqual({ behavior: 'allow', updatedInput: { a: 1 } })
  expect(spielen([{ type: 'control_cancel_request', request_id: 'r1' }], offen).anfragen).toEqual([])
  const danach = spielen([{ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'nein', is_error: true }] } }, { type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } }, { type: 'result', is_error: true }], offen)
  expect(danach.anfragen).toEqual([])
  expect(danach.eintraege).toMatchObject([{ ergebnis: 'nein', fehler: true }, { art: 'hinweis', text: 'Abgebrochen.' }])
})

test('Verbrauch des Abos, und keine Anzeige, wenn Claude Code ihn nicht nennt', () => {
  const antwort = (response: object) => ({ type: 'control_response', response: { request_id: VERBRAUCH, ...response } })
  const da = spielen([antwort({ subtype: 'success', response: { rate_limits: { five_hour: { utilization: 3.5, resets_at: '2026-12-30T05:50:00+00:00' }, seven_day: { utilization: 33, resets_at: null } } } })])
  expect(da.verbrauch).toEqual([{ art: 'fenster', prozent: 4, bis: Date.UTC(2026, 11, 30, 5, 50) }, { art: 'woche', prozent: 33, bis: null }])
  for (const r of [{ subtype: 'error', error: 'unbekannt' }, { subtype: 'success', response: { rate_limits: null } }, { subtype: 'success' }])
    expect(spielen([antwort(r)], da)).toEqual({ ...da, verbrauch: [] })
})

test('Unteragenten stören nicht, fehlende Anmeldung wird erklärt', () => {
  expect(spielen([{ ...delta('x'), parent_tool_use_id: 't1' }, { type: 'assistant', parent_tool_use_id: 't1', message: { content: [{ type: 'text', text: 'x' }] } }])).toEqual(LEER)
  const v = spielen([{ type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'Please run /login' }] } }, { type: 'result', is_error: true, result: 'Please run /login' }])
  expect(v.eintraege).toMatchObject([{ art: 'hinweis', anmelden: true }])
})

test('Pfade ab dem Projekt, Vergleich nur mit den geänderten Zeilen', () => {
  expect(relativ('c:\\P\\Kapitel ü\\a.tex', 'C:\\P')).toBe('Kapitel ü/a.tex')
  expect(relativ('C:\\Prüfung\\a.tex', 'C:\\P')).toBe('C:/Prüfung/a.tex')
  expect(beschreiben('Read', { file_path: 'C:\\P\\a.tex' }, 'C:\\P')).toEqual({ tut: 'Liest', was: 'a.tex' })
  expect(vergleich({ old_string: 'a\nb\nc\nd', new_string: 'a\nb\nX\nd' })).toEqual([
    { art: 'gleich', text: 'b' }, { art: 'weg', text: 'c' }, { art: 'neu', text: 'X' }, { art: 'gleich', text: 'd' },
  ])
  expect(vergleich({ content: 'neu' })).toEqual([{ art: 'neu', text: 'neu' }])
})
