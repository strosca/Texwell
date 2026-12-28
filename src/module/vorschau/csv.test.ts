import { expect, test } from 'vitest'
import { csvLesen } from './csv'

test('erkennt das Trennzeichen und achtet auf Anführungszeichen', () => {
  expect(csvLesen('\uFEFFt;Größe\r\n1,5;"a;b"\r\n2;"sagt ""ja"""\r\n')).toEqual([['t', 'Größe'], ['1,5', 'a;b'], ['2', 'sagt "ja"']])
  expect(csvLesen('a,b\n1,\n\n"x\ny",2')).toEqual([['a', 'b'], ['1', ''], ['x\ny', '2']])
  expect(csvLesen('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  expect(csvLesen('')).toEqual([])
})
