// Beispieltext für die Vorschau eines Layouts. Er zeigt alles, was sich einstellen lässt.
import type { Angaben } from './angaben'

export const QUELLE = `@book{muster2020,
  author    = {Mustermann, Erika},
  title     = {Ein Buch als Beispiel},
  year      = {2020},
  publisher = {Musterverlag},
}
`
const ABSATZ = 'Dieser Text zeigt nur, wie das Layout wirkt. An ihm lassen sich Schrift, Größe und Zeilenabstand beurteilen, und ob die Zeilen zu lang oder zu kurz geraten. Ein guter Absatz läuft ruhig durch, ohne dass große Lücken zwischen den Wörtern entstehen.'
const ZWEITER = 'Mit dem zweiten Absatz wird sichtbar, ob neue Absätze eingerückt sind oder mit Abstand beginnen. Dazu gehören auch längere Wörter wie Wärmeleitungsgleichung oder Geschwindigkeitsverteilung, an denen sich die Silbentrennung zeigt.'

export function kapitel(a: Angaben, mitKapiteln: boolean, mitLiteratur: boolean): string {
  const e = mitKapiteln ? ['chapter', 'section', 'subsection', 'subsubsection'] : ['section', 'subsection', 'subsubsection', 'paragraph']
  return `\\${e[0]}{Einleitung}
${ABSATZ}${mitLiteratur ? ' Eine Quelle steht dann so da: \\autocite{muster2020}.' : ''}

${ZWEITER}\\footnote{Eine Fußnote mit einem kurzen Hinweis.}

\\${e[1]}{Ziel der Arbeit}
${ABSATZ}

\\begin{itemize}
  \\item Der erste Punkt einer Liste
  \\item Der zweite Punkt, etwas länger als der erste
  \\item Der dritte Punkt
\\end{itemize}

\\${e[2]}{Ein Unterabschnitt}
${ZWEITER}
${a.mathe ? '\n\\begin{equation}\n  \\frac{\\partial T}{\\partial t} = a \\, \\frac{\\partial^2 T}{\\partial x^2}\n\\end{equation}\n' : ''}${a.einheiten ? '\nGemessen wurden \\SI{9.81}{\\metre\\per\\second\\squared}.\n' : ''}
\\begin{figure}[htbp]
  \\centering
  \\fbox{\\rule{0pt}{3cm}\\rule{0.6\\linewidth}{0pt}}
  \\caption{Ein Bild mit seiner Beschreibung}
  \\label{fig:probe}
\\end{figure}

\\${e[3]}{Eine Ebene tiefer}
${ABSATZ} Verweise wie der auf Bild~\\ref{fig:probe} lassen sich anklicken.

\\${e[0]}{Grundlagen}
${ABSATZ}

\\${e[1]}{Messwerte}
\\begin{table}[htbp]
  \\centering
  \\caption{Eine kleine Tabelle}
  \\begin{tabular}{lrr}
    ${a.schoeneTabellen ? '\\toprule' : '\\hline'}
    Probe & Länge & Breite \\\\
    ${a.schoeneTabellen ? '\\midrule' : '\\hline'}
    A & 12 & 7 \\\\
    B & 15 & 9 \\\\
    ${a.schoeneTabellen ? '\\bottomrule' : '\\hline'}
  \\end{tabular}
\\end{table}
${a.code ? '\n\\begin{lstlisting}[language=Python]\ndef größe(x):\n    return 2 * x  # verdoppelt\n\\end{lstlisting}\n' : ''}
${ZWEITER}

${ABSATZ}`
}
