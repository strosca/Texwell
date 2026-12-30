import { expect, test } from 'vitest'
import { faltbar, haengend, naechsterEinzug, struktur, umgebend } from './struktur'

const TEXT = String.raw`\section{Eins}
\begin{figure}
  \begin{tikzpicture}
    \draw (0,0);
  \end{tikzpicture}
\end{figure}
\subsection{Zwei}
Text
\section{Drei}
`
const bloecke = (t: string) => struktur(t).bloecke.map((b) => [b.name, b.zeile, b.bis, b.spalte])

test('Umgebungen mit Zeilen und Einzug', () => {
  expect(bloecke(TEXT)).toEqual([['tikzpicture', 3, 5, 2], ['figure', 2, 6, 0]])
  expect(umgebend(struktur(TEXT), 4)?.name).toBe('tikzpicture')
  expect(umgebend(struktur(TEXT), 2)?.name).toBe('figure')
  expect(umgebend(struktur(TEXT), 8)).toBeNull()
})

test('Klammern bekommen ihre Tiefe, beide Seiten dieselbe', () => {
  expect(struktur('\\frac{a_{1}}{b}').klammern.map((k) => k.tiefe)).toEqual([0, 1, 1, 0, 0, 0])
})

test('Kommentare, Wörtliches und \\{ zählen nicht', () => {
  expect(struktur('% {\n\\{ \\verb|{| \\url{a%b} 5\\% \\\\').klammern).toEqual([])
  expect(bloecke('\\begin{verbatim}\n\\begin{x}\n{\n\\end{verbatim}')).toEqual([['verbatim', 1, 4, 0]])
})

test('Eine vergessene Klammer stört nur bis zum Ende der Umgebung', () => {
  const s = struktur('\\begin{a}\n{\n\\end{a}\n{x}\n\\begin{b}\n\\end{b}')
  expect(s.bloecke.map((b) => b.name)).toEqual(['a', 'b'])
  expect(s.klammern.at(-1)!.tiefe).toBe(0)
  expect(bloecke('\\end{a}\n}\n\\[\nx\n\\]')).toEqual([['\\[', 3, 5, 0]])
})

test('Einklappen: Umgebung bis vor \\end, Abschnitt bis zum nächsten', () => {
  const s = struktur(TEXT), doc = { sliceString: (a: number, b: number) => TEXT.slice(a, b) }
  const weg = (zeile: string) => { const von = TEXT.indexOf(zeile), f = faltbar(s, doc, von, von + zeile.length); return f && TEXT.slice(0, f.from) + '…' + TEXT.slice(f.to) }
  expect(weg('\\begin{figure}')).toContain('\\begin{figure}…\\end{figure}\n\\subsection')
  expect(weg('\\section{Eins}')).toBe('\\section{Eins}…\n\\section{Drei}\n')
  expect(weg('\\section{Drei}')).toBeNull()
  expect(weg('Text')).toBeNull()
})

test('Der letzte Abschnitt endet vor \\end{document}', () => {
  const t = '\\begin{document}\n\\section{A}\nx\n\\end{document}\n', s = struktur(t)
  expect(t.slice(s.titel[0].ende)).toBe('\\end{document}\n')
})

test('Lange Zeilen gehen hinter der Klammer weiter, in der das meiste steht', () => {
  expect(haengend('  \\begin{groupplot}[projekt, group style={group size=2 by 1, horizontal sep=1.6cm},')).toBe(20)
  expect(haengend('\\caption{Gauß-Impulse und ihre normierten Spektren. Gleiche Farben gehören zusammen.}')).toBe(9)
  expect(haengend('  \\addplot[kurveA] {exp(-x^2/(2*0.25))}; \\addlegendentry{$\\sigma=0{,}5$}; \\addplot {x};')).toBe(4)
  expect(haengend('  Fließtext mit \\textbf{etwas Fettem}, der einfach lange weitergeht.')).toBe(2)
  expect(haengend('\\item Ein Punkt, der sich über mehr als eine Zeile zieht.')).toBe(6)
  expect(haengend('\\newcommand{\\einSehrLangerBefehlsname}[1]{\\einAnderer{und noch viel mehr Text, der hier darin steht}}')).toBeLessThanOrEqual(32)
})

test('Eingabetaste: unter das Argument, danach zurück', () => {
  expect(naechsterEinzug(['  \\begin{axis}[width=5cm,'], 2)).toBe(15)
  expect(naechsterEinzug(['  \\begin{axis}[width=5cm,', '               ymin=0]'], 2)).toBe(4)
  expect(naechsterEinzug(['\\caption{Eins', '         zwei}'], 2)).toBe(0)
  for (const z of ['Text', '  \\begin{axis}[', '\\foo{%', '\\left[0,1', 'im Intervall [0,1)', '\\draw[red] (0,0);']) expect(naechsterEinzug([z], 2)).toBeNull()
})
