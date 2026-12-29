import { expect, test } from 'vitest'
import { istStelle, zerlegen, zusammensetzen } from './stellen'

const text = 'eins\n<<<<<<< HEAD\nhier\n=======\ndort\nund dort\n>>>>>>> origin/main\nmitte\n<<<<<<< HEAD\n||||||| basis\nalt\n=======\nneu\n>>>>>>> origin/main\nende\n'

test('Stellen finden und mit der Wahl zusammensetzen', () => {
  const t = zerlegen(text)!
  expect(t.filter(istStelle)).toEqual([{ meine: ['hier'], andere: ['dort', 'und dort'] }, { meine: [], andere: ['neu'] }])
  expect(zusammensetzen(t, ['meine', 'meine'])).toBe('eins\nhier\nmitte\nende\n')
  expect(zusammensetzen(t, ['andere', 'andere'])).toBe('eins\ndort\nund dort\nmitte\nneu\nende\n')
  expect(zusammensetzen(t, ['beide', 'andere'])).toBe('eins\nhier\ndort\nund dort\nmitte\nneu\nende\n')
})

test('Ohne Konflikt bleibt der Text, Kaputtes wird abgelehnt', () => {
  const ohne = 'Titel\n=======\nText\n'
  expect(zusammensetzen(zerlegen(ohne)!, [])).toBe(ohne)
  expect(zerlegen(ohne)!.some(istStelle)).toBe(false)
  expect(zerlegen('a\n<<<<<<< HEAD\nb\n=======\n')).toBeNull()
  expect(zerlegen('a\n>>>>>>> x\n')).toBeNull()
})
