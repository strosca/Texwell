import { expect, test } from 'vitest'
import { finden, marken, unentschieden } from './finden'

const werte = (text: string, pfad = 'main.tex') => finden([{ pfad, text }]).map((f) => f.wert)

test('findet Verfasser, Nummern, Betreuende und Adressen', () => {
  const t = String.raw`\documentclass{article}
\newcommand{\matrikelnummer}{4711042}
\newcommand{\betreuer}{Prof.~Dr.-Ing. Erika Beispiel}
\author{Max Mustermann \and Mia Musterfrau\\mia@example.org}
\hypersetup{pdfauthor={Max Mustermann}}
\begin{document}
\begin{titlepage}
Matrikelnummer: 1234567\\
Zweitgutachter: Dr. rer. nat. Otto Probe\\
vorgelegt von\\ Nina Neu\\
\end{titlepage}
Wir danken Herrn Dr. Hans-Peter Hilfreich für die Messung.
\end{document}`
  const w = werte(t)
  for (const x of ['4711042', 'Prof. Dr.-Ing. Erika Beispiel', 'Max Mustermann', 'Mia Musterfrau', 'mia@example.org', '1234567', 'Dr. rer. nat. Otto Probe', 'Nina Neu', 'Dr. Hans-Peter Hilfreich']) expect(w).toContain(x)
  expect(w).not.toContain('Erika Beispiel')
})
test('Markiertes, Platzhalter, Quellen und gewöhnlicher Text sind keine Funde', () => {
  expect(werte(String.raw`\documentclass{article}\author{\private{Max Mustermann}}\begin{document}\section{Drift}Die Drehung beträgt 12345 und $\alpha$. Name: Vorname Nachname\\Betreuung: & \BetreuerEins \\ Semester: & \Semester\end{document}`)).toEqual([])
  expect(werte('author = {Carslaw, H. S.}', 'a.bib')).toEqual([])
  expect(werte(String.raw`\newcommand{\autor}[1]{\textbf{#1}}`)).toEqual([])
})
test('Marken und was noch offen ist', () => {
  expect(marken(String.raw`\providecommand{\private}[1]{#1} \private{ a {b} } \privat{x} \private{#1}`).map((m) => m.text)).toEqual(['a {b}'])
  const f = [{ wert: 'Erika Muster', pfad: '' }, { wert: '123456', pfad: '' }]
  expect(unentschieden(f, ['Dr. erika~muster'], ['123456'])).toEqual([])
  expect(unentschieden(f, ['Musterstadt'], [])).toEqual(f)
})
