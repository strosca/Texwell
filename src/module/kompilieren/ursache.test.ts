import { expect, test } from 'vitest'
import tex from './proben/main.tex?raw'
import bib from './proben/q.bib?raw'
import biber from './proben/a.log?raw'
import prozent from './proben/b.log?raw'
import bibtex from './proben/c.log?raw'
import { auswerten } from './log'
import { namensstelle, ursache } from './ursache'

const rein = (t: string) => t.replace(/\r/g, '')
const mit = (zitate: string) => [{ pfad: 'main.tex', text: rein(tex).replace('eins,zwei,drei', zitate) }, { pfad: 'q.bib', text: rein(bib) }]
/** Jede Meldung als „Datei:Zeile markierter Text“. */
const stellen = (log: string, texte: { pfad: string; text: string }[], gut = true) => auswerten(rein(log), '', 'C:/P', 'main.tex', texte, gut).map((p) => {
  const z = texte.find((t) => t.pfad === p.pfad)?.text.split('\n')[p.zeile! - 1] ?? ''
  return `${p.pfad}:${p.zeile} ${p.von === undefined ? '?' : z.slice(p.von, p.von + 12)}`
})

const IM_TEXT = ['main.tex:5 \\auchnicht{}', 'main.tex:13 \\falsch{d}', 'main.tex:17 & e \\\\', 'main.tex:18 \\nochwas h', 'main.tex:21 $x ohne Ende', 'main.tex:23 _b drin} \\& ', 'main.tex:23 & y}']
const IN_QUELLEN = ['q.bib:1 & Co.KG}, ti', 'q.bib:1 & mehr}, yea', 'q.bib:1 & W}, url={h', 'q.bib:2 _strich}, ye', 'q.bib:3 \\gibtsnicht ']

// Die Protokolle stammen von echten Läufen. TeX nennt darin für fast alles eine andere Zeile.
test('Jede Meldung führt zur Ursache, mit Biber und mit BibTeX', () => {
  for (const log of [biber, bibtex]) expect(stellen(log, mit('eins,zwei,drei')).sort()).toEqual([...IM_TEXT, ...IN_QUELLEN].sort())
})

test('Ein % in einer Quelle: genau eine Meldung statt vieler Folgefehler', () => {
  const s = stellen(prozent, mit('eins,vier'), false)
  expect(s.filter((z) => z.startsWith('q.bib:4'))).toEqual(['q.bib:4 % mehr}, yea'])
  expect(s.some((z) => /main.tex:2[45]/.test(z))).toBe(false)
})

test('Nur zitierte Quellen, und Adressen dürfen ein & enthalten', () => {
  expect(stellen('', mit('zwei'))).toEqual([])
  expect(stellen('', mit('eins'))).toEqual(IN_QUELLEN.slice(0, 3))
})

test('Offene Klammern und Umgebungen', () => {
  const texte = [{ pfad: 'main.tex', text: 'Text\n\nEin \\textbf{Wort\nund mehr\n\n\\begin{itemize}\n\\item x\n\\end{document}' }]
  expect(ursache('Paragraph ended before \\text@command was complete.', 'main.tex', 5, [], texte)).toMatchObject({ zeile: 3, von: 11 })
  expect(ursache('\\begin{itemize} on input line 6 ended by \\end{document}.', 'main.tex', 8, [], texte)).toMatchObject({ zeile: 6, von: 0, bis: 15 })
})

test('Warnungen: Verweise in Umgebungen, doppelte Labels, fehlende Literaturdatei', () => {
  const texte = [{ pfad: 'main.tex', text: '\\label{a}\n% \\label{a}\n\\begin{align}\nx \\ref{b, c}\n\\end{align}\n\\label{a}\\addbibresource{x.bib}' }]
  expect(namensstelle('ref', 'c', 'main.tex', 5, texte)).toMatchObject({ zeile: 4, von: 10, bis: 11 })
  expect(namensstelle('label', 'a', undefined, undefined, texte)).toMatchObject({ zeile: 6, von: 7 })
  expect(namensstelle('datei', 'x.bib', undefined, undefined, texte)).toMatchObject({ zeile: 6 })
})
