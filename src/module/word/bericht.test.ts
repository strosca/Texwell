import { expect, test } from 'vitest'
import { berichttext, lagetext } from './bericht'

test('nennt die Hinweise kurz', () => {
  expect(berichttext([])).toBe('Aus Word übernommen.')
  expect(berichttext(['A fehlt.', 'B fehlt.'])).toBe('Aus Word übernommen. A fehlt. B fehlt. Das steht auch oben in main.tex.')
  expect(berichttext(['A.', 'B.', 'C.', 'D.'])).toBe('Aus Word übernommen. A. B. C. Dazu ein weiterer Hinweis oben in main.tex.')
  expect(berichttext(['A.', 'B.', 'C.', 'D.', 'E.'])).toContain('Dazu 2 weitere Hinweise')
})

test('zeigt den Zwischenstand', () => {
  expect(lagetext('Pandoc wird geladen', 0.404)).toBe('Pandoc wird geladen, 40 %')
  expect(lagetext('Pandoc wird geladen', 1.01)).toBe('Pandoc wird geladen, 100 %')
  expect(lagetext('Word-Datei wird gelesen', null)).toBe('Word-Datei wird gelesen …')
})
