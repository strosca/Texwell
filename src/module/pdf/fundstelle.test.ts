import { expect, test } from 'vitest'
import { kern, suchen } from './fundstelle'

const s = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y], width: str.length * 10, height: 10 })

test('Text aus dem LaTeX im PDF finden, trotz Trennung und Befehlen', () => {
  expect(kern('\\textbf{\\"Ubung}~zu M.\\ Sc.')).toBe('ÜbungzuMSc')
  const seite = [s('Bachelor-', 0, 100), s('arbeit von', 0, 88), s('Erika', 100, 88), s('arbeit', 0, 50)]
  expect(suchen(seite, 'Bachelorarbeit')).toEqual([[[0, 97.5, 80, 108.5], [0, 85.5, 60, 96.5]]])
  expect(suchen(seite, 'von Erika')).toEqual([[[70, 85.5, 150, 96.5]]])
  expect(suchen(seite, 'arbeit')).toHaveLength(2)
  expect(suchen(seite, '---')).toEqual([])
})
