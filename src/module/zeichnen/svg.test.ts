import { expect, test } from 'vitest'
import { einlesen, hexfarbe, leereZeichnung, schreiben, seiteLesen, seiteSetzen, stricherkennen, strichmuster } from './svg'

const seite = (attribute: string) => seiteLesen(einlesen(`<svg xmlns="http://www.w3.org/2000/svg" ${attribute}/>`).svg)

test('Größe der Seite in mm', () => {
  expect(seite('width="210mm" height="297mm" viewBox="0 0 210 297"')).toEqual({ breite: 210, hoehe: 297, x: 0, y: 0, b: 210, h: 297 })
  expect(seite('width="72pt" height="36" viewBox="0 0 10 5"').breite).toBeCloseTo(25.4)
  expect(seite('viewBox="5 5 96 48"')).toMatchObject({ breite: 25.4, x: 5, b: 96 })
  expect(seite('width="100%" height="100%" viewBox="0 0 96 48"').hoehe).toBeCloseTo(12.7)
  expect(seite('')).toMatchObject({ b: 300, h: 150 })
  const g = einlesen(leereZeichnung(210, 297))
  seiteSetzen(g.svg, { breite: 100, hoehe: 10, x: 3, y: 4, b: 100, h: 10 })
  expect(schreiben(g)).toContain('width="100mm" height="10mm" viewBox="3 4 100 10"')
})

test('Säubert und lässt den Rest stehen', () => {
  const g = einlesen('<?xml version="1.0"?>\n<!-- a -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="x()"><script>x()</script><a xlink:href="java&#10;script:x()"><rect onclick="x()" style="fill:red"/></a><use href="#a"/></svg>\n<!-- z -->\n')
  const aus = schreiben(g)
  expect(aus).not.toMatch(/script|onload|onclick/)
  expect(aus).toMatch(/^<\?xml version="1.0"\?>\n<!-- a -->\n<svg[^]*style="fill:red"[^]*href="#a"[^]*<\/svg>\n<!-- z -->\n$/)
  expect(() => einlesen('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>')).toThrow('kein gültiges SVG')
  expect(() => einlesen('<html/>')).toThrow()
})

test('Striche und Farben', () => {
  for (const art of ['durch', 'gestrichelt', 'gepunktet', 'strichpunkt'] as const) expect(stricherkennen(strichmuster(art, 0.5), 0.5)).toBe(art)
  expect(hexfarbe('rgb(255, 0, 16)')).toBe('#ff0010')
  expect(hexfarbe('rgba(0, 0, 0, 0)')).toBeNull()
  expect(hexfarbe('none')).toBeNull()
})
