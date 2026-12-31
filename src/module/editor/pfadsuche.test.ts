import { expect, test } from 'vitest'
import { kandidaten, pfadeInZeile } from './pfadsuche'

const namen = (z: string) => pfadeInZeile(z).map((f) => { expect(z.slice(f.von, f.bis)).toBe(f.pfad); return f.pfad })

test('findet Pfade an der richtigen Stelle', () => {
  expect(namen('\\input{kapitel/01_einleitung} \\include{ a b }')).toEqual(['kapitel/01_einleitung', 'a b'])
  expect(namen('  \\includegraphics[width=0.5\\textwidth]{julia_1}% \\input{x}')).toEqual(['julia_1'])
  expect(namen('\\bibliography{eins, zwei}')).toEqual(['eins', 'zwei'])
  expect(namen('\\addplot table[x=x] {daten/farn.dat};')).toEqual(['daten/farn.dat'])
  expect(namen('% \\input{x}')).toEqual([])
  expect(namen('5\\,\\% \\input{x}')).toEqual(['x'])
  expect(namen('\\input{#1} \\section{Kapitel} \\input{\\ordner/x}')).toEqual([])
})

test('sucht wie LaTeX', () => {
  const [bild] = pfadeInZeile('\\includegraphics{fraktal}')
  expect(kandidaten(bild, 'main.tex', 'kapitel/a.tex', ['bilder/'])).toContain('bilder/fraktal.png')
  const [text] = pfadeInZeile('\\input{../teile/x}')
  expect(kandidaten(text, 'arbeit/main.tex', 'arbeit/main.tex', [])[0]).toBe('teile/x.tex')
  // Liegt die Hauptdatei im Unterordner, zählen Pfade auch ab dem Projektordner.
  expect(kandidaten(bild, 'arbeit/main.tex', 'arbeit/main.tex', ['arbeit/bilder/'])).toContain('arbeit/bilder/fraktal.png')
})
