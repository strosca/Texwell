import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { leerraumAenderungen, ordnen } from './ordnen'

const r = String.raw
const fertig = (t: string, bib = false) => {
  const e = ordnen(t, { bib })
  if ('problem' in e) throw e.problem.zeile + ': ' + e.problem.text
  // Ein zweites Mal ändert nichts mehr, und außer Leerraum ist alles gleich.
  expect(ordnen(e.text, { bib })).toEqual(e)
  expect(leerraumAenderungen(t, e.text)).not.toBeNull()
  return e.text
}
const problem = (t: string) => { const e = ordnen(t); return 'problem' in e ? e.problem : null }

test('Einzüge, Listen und eigene Zeilen', () => {
  expect(fertig(r`\section{A}
Text  mit   Lücken. \begin{itemize} \item eins
weiter
		\item zwei \begin{enumerate}
\item innen
\end{enumerate}
\end{itemize} Danach.



\subsection{B}`)).toBe(r`\section{A}
Text mit Lücken.
\begin{itemize}
	\item eins
		weiter
	\item zwei
		\begin{enumerate}
			\item innen
		\end{enumerate}
\end{itemize}
Danach.

\subsection{B}
`)
})

test('Vor Überschriften eine Leerzeile, im Vorspann nur Einzüge', () => {
  expect(fertig(r`\documentclass{article}
\newcommand{\x}[1]{%
a  b #1%
}
\hypersetup{
colorlinks   = true,
}
\begin{document}
Text
\section{A}
\label{a}
Mehr
\end{document}`)).toBe(r`\documentclass{article}
\newcommand{\x}[1]{%
	a  b #1%
}
\hypersetup{
	colorlinks   = true,
}
\begin{document}
Text

\section{A}
\label{a}
Mehr
\end{document}
`)
})

test('Tabellen und Gleichungen werden bündig', () => {
  expect(fertig(r`\begin{tabular}{lll}
\toprule
Größe&Wert & Einheit\\ \midrule
$a$ & 1,5 & m \\
\multicolumn{2}{l}{zusammen, recht lang} & \& \\ % Anmerkung
\bottomrule
\end{tabular}
\begin{align}
a &= b \\
abc &= \begin{pmatrix} 1 & 2 \end{pmatrix}
\end{align}`)).toBe(r`\begin{tabular}{lll}
	\toprule
	Größe & Wert & Einheit \\ \midrule
	$a$   & 1,5  & m       \\
	\multicolumn{2}{l}{zusammen, recht lang} & \&      \\ % Anmerkung
	\bottomrule
\end{tabular}
\begin{align}
	a   &= b \\
	abc &= \begin{pmatrix} 1 & 2 \end{pmatrix}
\end{align}
`)
})

test('Wörtliches bleibt Zeichen für Zeichen', () => {
  const t = r`\begin{figure}
\begin{lstlisting}
  a   {  &  \begin{x}


      b
\end{lstlisting}
\end{figure}
\verb|a   {  %|  und \url{http://a.de/%7Bx}  hier
`
  const e = fertig(t)
  expect(e).toContain('\n  a   {  &  \\begin{x}\n\n\n      b\n\\end{lstlisting}')
  expect(e).toContain('\\verb|a   {  %|  und')
  expect(fertig('\\lstnewenvironment{code}{}{}\n\\begin{code}\n   }\n\\end{code}\n')).toContain('\n   }\n')
})

test('Kommentare und Leerzeichen, auf die es ankommt', () => {
  expect(fertig('{%\na%\n}\nWort\\ \nmit\\  zwei % so   bleibt   das\n50\\% \\begin{equation}\nx\n\\end{equation}% \nText')).toBe('{%\n\ta%\n}\nWort\\ \nmit\\  zwei % so   bleibt   das\n50\\%\n\\begin{equation}\n\tx\n\\end{equation}%\nText\n')
  // Ohne Leerzeichen davor entstünde durch einen Umbruch eines.
  expect(fertig('a\\begin{equation}x\\end{equation}b\n')).toBe('a\\begin{equation}x\\end{equation}b\n')
})

test('Definitionen mit halben Umgebungen, Optionen über mehrere Zeilen', () => {
  expect(fertig(r`\newenvironment{kasten}{%
\begin{center}
}{%
\end{center}
}
\begin{axis}[
width=5cm,
]
\addplot {x};
\end{axis}
\[
x
\]`)).toBe(r`\newenvironment{kasten}{%
	\begin{center}
}{%
	\end{center}
}
\begin{axis}[
		width=5cm,
	]
	\addplot {x};
\end{axis}
\[
	x
\]
`)
})

test('Fortsetzungen in Formeln und Zeichnungen bleiben eingerückt', () => {
  expect(fertig(r`\begin{equation}
      a = b
         + c
         \begin{pmatrix} 1 \\
           2
         \end{pmatrix}
      d
\end{equation}
\begin{axis}[
    width=8cm, legend style={at={(0,1)}},
    domain=0:10]
  \foreach \r in {1,2}
    \addplot[red] {x};
  \addplot {x};
\end{axis}
\begin{axis}[width=8cm,
xmin=0]
\addplot {x};
\end{axis}`)).toBe(r`\begin{equation}
	a = b
		+ c
		\begin{pmatrix} 1 \\
			2
		\end{pmatrix}
	d
\end{equation}
\begin{axis}[
		width=8cm, legend style={at={(0,1)}},
		domain=0:10]
	\foreach \r in {1,2}
		\addplot[red] {x};
	\addplot {x};
\end{axis}
\begin{axis}[width=8cm,
             xmin=0]
	\addplot {x};
\end{axis}
`.replace(/\t/g, '  '))
})

test('Fehler werden genannt statt verschlimmert', () => {
  expect(problem('a\n\\begin{itemize}\n\\item x\n')).toMatchObject({ zeile: 2, text: '„\\begin{itemize}“ wird nicht geschlossen.' })
  expect(problem('\\begin{a}\n\\end{b}\n')?.zeile).toBe(1)
  expect(problem('x\n}\n')?.zeile).toBe(2)
  expect(problem('\\textbf{x\n\ny\n')?.zeile).toBe(1)
  expect(problem('\\end{a}\n')?.text).toContain('fehlt')
  expect(problem('\\obeylines\n')?.zeile).toBe(0)
})

test('Literatur', () => {
  expect(fertig('@book{a,\ntitle = {50% {X}},\n\tyear   = 1999\n}\n\n\n@article{b,\nurl={x}}\n', true)).toBe('@book{a,\n\ttitle = {50% {X}},\n\tyear   = 1999\n}\n\n@article{b,\n\turl={x}}\n')
})

test('Alle mitgelieferten Vorlagen lassen sich formatieren', () => {
  const alle = (o: string): string[] => readdirSync(o).flatMap((n) => (statSync(join(o, n)).isDirectory() ? alle(join(o, n)) : [join(o, n)]))
  for (const p of alle('src-tauri/vorlagen')) if (/\.(tex|bib)$/.test(p)) fertig(readFileSync(p, 'utf8').replace(/\r\n/g, '\n'), p.endsWith('.bib'))
})

test('Der Cursor bleibt: nur der Leerraum wird ersetzt', () => {
  expect(leerraumAenderungen('a  b\nc', 'a b\n\tc\n')).toEqual([{ from: 1, to: 3, insert: ' ' }, { from: 4, to: 5, insert: '\n\t' }, { from: 6, to: 6, insert: '\n' }])
  expect(leerraumAenderungen('ab', 'a c')).toBeNull()
})

test('Argumente über mehrere Zeilen stehen untereinander', () => {
  expect(fertig(r`\begin{tikzpicture}
  \begin{groupplot}[projekt, group style={group size=2 by 1,
  horizontal sep=1.6cm},
  width=7.6cm,
      ymin=0]
  \nextgroupplot[title={Zeit},
  xlabel={$t$}]
  \addplot[kurveA] {x};
  \draw[->] (0,0) -- (1,1) node[right] {a};
  $[0,1)$
  \end{groupplot}
\end{tikzpicture}
\caption{Ein langer Titel,
der weitergeht}
\footnote{
hängt
}
Text \footnote{Mitten im Satz
weiter}
\frame{\begin{center}
x
\end{center}}`)).toBe(r`\begin{tikzpicture}
  \begin{groupplot}[projekt, group style={group size=2 by 1,
                                          horizontal sep=1.6cm},
                    width=7.6cm,
                    ymin=0]
    \nextgroupplot[title={Zeit},
                   xlabel={$t$}]
    \addplot[kurveA] {x};
    \draw[->] (0,0) -- (1,1) node[right] {a};
    $[0,1)$
  \end{groupplot}
\end{tikzpicture}
\caption{Ein langer Titel,
         der weitergeht}
\footnote{
  hängt
}
Text \footnote{Mitten im Satz
  weiter}
\frame{\begin{center}
    x
\end{center}}
`)
})
