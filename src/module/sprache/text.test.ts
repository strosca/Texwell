import { describe, expect, it } from 'vitest'
import { imWoerterbuch, spracheErkennen, stimmt, vorbereiten, zuPruefen } from './text'

describe('spracheErkennen', () => {
  it.each([
    ['\\usepackage[english,ngerman]{babel}', 'de-DE'],
    ['\\usepackage[ngerman, english]{babel}', 'en-US'],
    ['\\usepackage[main=british,ngerman]{babel}', 'en-GB'],
    ['\\usepackage[ngerman,shorthands=off]{babel}', 'de-DE'],
    ['% \\usepackage[ngerman]{babel}\n\\usepackage[american]{babel}', 'en-US'],
    ['\\documentclass[12pt,naustrian]{article}\n\\usepackage{babel}', 'de-AT'],
    ['\\usepackage[french]{babel}', 'aus'],
    ['\\setdefaultlanguage[variant=british]{english}', 'en-GB'],
    ['\\setmainlanguage{german}', 'de-DE'],
    ['This is the theory of heat and it is good.', 'en-US'],
    ['Das ist die Theorie und mehr.', 'de-DE'],
    ['', 'de-DE'],
  ])('%s', (text, sprache) => expect(spracheErkennen(text)).toBe(sprache))
})

it('prüft nur Dateien mit Fließtext', () => {
  expect(zuPruefen('a.tex', 'Text')).toBe(true)
  expect(zuPruefen('main.tex', '\\documentclass{article}\n\\begin{document}')).toBe(true)
  expect(zuPruefen('vorspann.tex', '\\usepackage{amsmath}')).toBe(false)
  expect(zuPruefen('a.sty', 'Text')).toBe(false)
})

it('verschiebt beim Vorbereiten keine Stelle', () => {
  const text = 'a\n\\usepackage[english,\n  ngerman]{babel}\n\\foreignlanguage{english}{colour} \\begin{otherlanguage}{english}'
  for (const s of ['de-DE', 'en-GB'] as const) {
    const neu = vorbereiten(text, s)
    expect(neu).not.toContain('babel')
    expect(neu.split('\n').map((z) => z.length)).toEqual(text.split('\n').map((z) => z.length))
  }
  expect(vorbereiten(text, 'en-GB')).toContain('\\foreignlanguage{british}{colour} \\begin{otherlanguage}{british}')
})

describe('stimmt', () => {
  const pruefen = (text: string, wort: string, regel: string, streng = false) => stimmt(text, text.indexOf(wort), text.indexOf(wort) + wort.length, regel, streng)
  it('behält echte Funde', () => {
    expect(pruefen('Ein Feler hier', 'Feler', 'GERMAN_SPELLER_RULE')).toBe(true)
    expect(pruefen('\\emph{Feler}', 'Feler', 'GERMAN_SPELLER_RULE')).toBe(true)
    expect(pruefen('Ende. und weiter', 'und', 'UPPERCASE_SENTENCE_START')).toBe(true)
    expect(pruefen('Das Haus, dass steht', 'dass', 'DAS_DASS')).toBe(true)
  })
  it('verwirft Funde rund um Formeln und Befehle', () => {
    expect(pruefen('$T_\\text{hom}$', 'hom', 'GERMAN_SPELLER_RULE')).toBe(false)
    expect(pruefen('$T_{\\mathrm{hom}}$', 'hom', 'GERMAN_SPELLER_RULE')).toBe(false)
    expect(pruefen('das $n$-te Glied', '-te', 'GERMAN_SPELLER_RULE')).toBe(false)
    expect(pruefen('\\end{equation}\nwobei gilt', 'wobei', 'UPPERCASE_SENTENCE_START')).toBe(false)
    expect(pruefen('\\]\nwobei gilt', 'wobei', 'DE_CASE')).toBe(false)
    expect(pruefen('\\qty{80}{\\percent}, dann', '{\\percent},', 'KOMMA')).toBe(false)
  })
  it('meldet Geschmacksfragen nur auf Wunsch', () => {
    expect(pruefen('Potential', 'Potential', 'Z_ANSTATT_T')).toBe(false)
    expect(pruefen('Potential', 'Potential', 'Z_ANSTATT_T', true)).toBe(true)
  })
})

it('kennt Wörter auch am Satzanfang', () => {
  const buch = new Set(['skyrmionisch', 'Texwell'])
  expect(imWoerterbuch('Skyrmionisch', buch)).toBe(true)
  expect(imWoerterbuch('Texwell', buch)).toBe(true)
  expect(imWoerterbuch('texwell', buch)).toBe(false)
})
