import { expect, test, vi } from 'vitest'

vi.mock('../projekt/projekt', () => ({ projektSchliessen: () => {}, useProjekt: { getState: () => ({ einstellungen: { projekte: {} } }) } }))
const { umsetzen } = await import('./geruest')

const vorher = { 'main.tex': '\\title{Titel der Arbeit}\n\\textbf{a}\n\\begin{document}\n$1 & x\n\\end{document}\n', 'kapitel/a.tex': 'A\n' }

test('Antworten von Claude ändern das Gerüst ganz oder gar nicht', () => {
  const r = umsetzen('HINWEIS: Fett ist weg.\n<<<ERSETZEN main.tex\n\\textbf{a}\n===\n\\textit{$&}\n>>>\n\n<<<ERSETZEN main.tex\n\\textit{$&}\n===\n>>>\n<<<DATEI kapitel/neu.tex\n\\chapter{Kapitel}\n\nText\n>>>', vorher)
  expect(r.hinweis).toBe('Fett ist weg.')
  expect(r.dateien['main.tex']).toBe('\\title{Titel der Arbeit}\n\n\\begin{document}\n$1 & x\n\\end{document}\n')
  expect(r.dateien['kapitel/neu.tex']).toBe('\\chapter{Kapitel}\n\nText\n')
  expect(r.dateien['kapitel/a.tex']).toBe('A\n')
  expect(umsetzen('HINWEIS: Welche Farbe?', vorher)).toEqual({ hinweis: 'Welche Farbe?', dateien: vorher })
  for (const falsch of ['<<<ERSETZEN main.tex\ngibt es nicht\n===\nx\n>>>', '<<<ERSETZEN main.tex\n\\\n===\nx\n>>>', '<<<ERSETZEN fehlt.tex\na\n===\nx\n>>>', '<<<DATEI ../raus.tex\nx\n>>>', '<<<DATEI .latexmkrc\nx\n>>>', '<<<DATEI C:/raus.tex\nx\n>>>', '<<<DATEI bild.exe\nx\n>>>', '<<<DATEI a.tex\nohne Ende'])
    expect(() => umsetzen(falsch, vorher), falsch).toThrow()
})
