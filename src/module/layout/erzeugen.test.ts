import { expect, test } from 'vitest'
import { alsAnleitung, FELDER, pruefen } from './angaben'
import { dateien, dehnung, setzbar } from './erzeugen'

test('Ohne Angaben entsteht ein schlichtes Dokument', () => {
  const d = dateien({})
  expect(Object.keys(d).sort()).toEqual(['layout.tex', 'main.tex'])
  expect(d['layout.tex']).not.toMatch(/geometry|setspace|komafont|scrlayer|xcolor/)
  expect(d['main.tex']).toContain('{scrartcl}')
})

test('Was angegeben ist, wird umgesetzt, und nur das', () => {
  const t = dateien({ art: 'bericht', groesse: 11.5, randLinks: 3, zeilenabstand: 1.5, groesseKapitel: 20, vorAbschnitt: 18, kopfRechts: '{Kapitel} & {Titel}', nummernTiefe: '2' })
  expect(t['main.tex']).toContain('fontsize=11.5pt')
  expect(t['main.tex']).toContain('\\newcommand{\\titel}{Titel der Arbeit}')
  expect(t['main.tex']).not.toContain('maketitle')
  const l = t['layout.tex']
  expect(l).toContain('\\usepackage[inner=3cm]{geometry}')
  expect(l).toContain('\\setstretch{1.25}')
  expect(l).toContain('\\setkomafont{chapter}{\\fontsize{20pt}{24pt}\\selectfont}')
  expect(l).toContain('\\RedeclareSectionCommand[afterindent=false, beforeskip=18pt]{section}')
  expect(l).toContain('\\ohead{{\\leftmark} \\& {\\titel}}')
  expect(l).toContain('\\setcounter{secnumdepth}{1}')
})

test('Text mit Sonderzeichen macht das Dokument nicht kaputt', () => {
  expect(setzbar('Müller & Söhne, 50 % \\& mehr_x {\\LaTeX}')).toBe('Müller \\& Söhne, 50 \\% \\& mehr\\_x {\\LaTeX}')
  expect(setzbar('offen { und \\')).toBe('offen  und ')
  expect([1, 1.5, 2].map((n) => Math.round(dehnung(n) * 100) / 100)).toEqual([1, 1.25, 1.67])
})

test('Prüfen behält nur Gültiges, auch von Claude', () => {
  expect(pruefen({ groesse: '11,5', randOben: 99, art: 'bericht', schrift: 'comic', inhalt: true, quer: false, ueberFarbe: '#1A5FB4', textfarbe: 'red', titel: 'A\nB', boese: 'x', nummernTiefe: 2 })).toEqual({ groesse: 11.5, art: 'bericht', inhalt: true, ueberFarbe: '#1a5fb4', titel: 'A B', nummernTiefe: '2' })
  expect(pruefen(null)).toEqual({})
  expect(new Set(FELDER.map((f) => f.id)).size).toBe(FELDER.length)
  for (const f of FELDER) expect(alsAnleitung()).toContain(`- ${f.id}: `)
})
