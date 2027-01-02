import { expect, test } from 'vitest'
import { ableiten } from './ableiten'
import { stellen } from './persoenlich'

const haupt = String.raw`% !TEX program = pdflatex
\documentclass[12pt]{report}
\input{preamble} % Pakete
\author{Erika Geheim}
\newcommand{\matrikelnummer}{4711042}
\hypersetup{pdfauthor={Erika Geheim}, pdftitle=Geheime Wellen, colorlinks}
\begin{document}
\begin{titlepage}
  \centering
  \includegraphics[width=3cm]{bilder/logo}\\[1cm]
  {\Large Bachelorarbeit}\\
  {\huge\textbf{Geheime Wellen\\ im Kanal}}\\[2cm]
  vorgelegt von\\ {\large Erika Geheim}\\
  Matr.-Nr.: 4711042\\
  \begin{tabular}{ll}
    Erstgutachter: & Prof. Dr. Klaus Verborgen \\
    Zweitgutachterin: & Dr. Ina Versteckt \\
    Datum: & 12. Mai 2026
  \end{tabular}\\
  Universität Musterstadt
\end{titlepage}
\kopf{Eidesstattliche Erklärung}
Hiermit erkläre ich, dass ich die Arbeit „Geheime Wellen im Kanal“ selbst verfasst habe. % hat Erika Geheim, 4711042 gesagt
\vspace{2cm}
Kassel, im Mai 2026 \hfill E.\ Geheim
\begingroup
\let\clearpage\relax
\tableofcontents
\endgroup
\include{kapitel/01-Geheime Wellen}
\include{kapitel/02-stand}
\input{kapitel/03-lose}
\appendix
\chapter{Rohdaten}
Geheimer Anhang
{\small\bibliography{quellen}}
\end{document}`
const texte = [
  { pfad: 'main.tex', text: haupt },
  { pfad: 'eigenes.sty', text: '\\newcommand{\\grosskapitel}[1]{\\refstepcounter{chapter}\\addcontentsline{toc}{chapter}{#1}{\\Large #1}}' },
  { pfad: 'kapitel/03-lose.tex', text: 'Geheimer Fließtext ohne jede Überschrift, der trotzdem lang genug ist, damit er als Text gilt.\n\\grosskapitel{Geheim}\nGeheim' },
  { pfad: 'preamble.tex', text: '\\usepackage{graphicx}\n\\newcommand{\\kopf}[1]{\\chapter*{#1}}\n\\newacronym{gw}{GW}{Geheime Wellen}\n\\newcommand{\\R}{\\mathbb{R}}\n\\usepackage[ngerman]{babel}\n\\fancyhead[R]{E. Geheim}\n% ' + 'lang '.repeat(30) },
  { pfad: 'kapitel/01-Geheime Wellen.tex', text: '\\chapter[kurz]{Geheime \\emph{Wellen}}\\label{ch:geheim}\nGeheimer Text mit \\verb|\\section{x}| und 50\\,\\%.\n\\begin{figure}\\includegraphics{bilder/geheim}\\caption{Geheim}\\end{figure}\n\\section{Geheimes Modell}\n\\begin{lstlisting}\n\\section{kein Kopf}\n\\end{lstlisting}\n\\newpage {\\bf Geheim} $x$\n\\input{tabelle}\n\\cleardoublepage' },
  { pfad: 'kapitel/02-stand.tex', text: '\\chapter{Zusammenfassung}\nGeheim.' }, { pfad: 'tabelle.tex', text: 'Geheim' }, { pfad: 'alt.tex', text: 'Geheim' },
  { pfad: 'quellen.bib', text: '@book{geheim, title={Geheim}}' },
]

test('Aus einem Projekt bleibt das Gerüst, ohne Text, Namen und Nummern', () => {
  const g = ableiten(texte, ['bilder/logo.png', 'bilder/geheim.png', 'uni.bst', 'daten.csv'])
  expect(JSON.stringify({ ...g, kapitel: [] })).not.toMatch(/geheim(?!\.png)|4711042|Mai 2026|kein Kopf/i)
  expect(Object.keys(g.dateien).sort()).toEqual(['eigenes.sty', 'kapitel/kapitel-01.tex', 'main.tex', 'literatur.bib', 'preamble.tex'].sort())
  expect(g.beilagen).toEqual({ 'bilder/logo.png': 'bilder/logo.png', 'uni.bst': 'uni.bst' })
  const m = g.dateien['main.tex']
  for (const da of ['% !TEX program = pdflatex', '\\input{preamble} % Pakete', '\\author{Vorname Nachname}', '\\newcommand{\\matrikelnummer}{0000000}', 'pdftitle=Titel der Arbeit, colorlinks', '{\\Large Bachelorarbeit}', '{\\huge\\textbf{Titel der Arbeit\\\\ }}',
    'vorgelegt von\\\\ {\\large Vorname Nachname}', 'Matr.-Nr.: 0000000', 'Erstgutachter: & Prof. Dr. Klaus Verborgen', 'Zweitgutachterin: & Dr. Ina Versteckt', 'Datum: & TT.MM.JJJJ', 'Kassel, TT.MM.JJJJ', 'Universität Musterstadt',
    '\\kopf{Eidesstattliche Erklärung}\nHiermit erkläre ich', '\\begingroup\n\\let\\clearpage\\relax\n\\tableofcontents\n\\endgroup', '\\include{kapitel/kapitel-01}\n\n\\appendix', '\\bibliography{literatur}']) expect(m).toContain(da)
  expect(g.dateien['kapitel/kapitel-01.tex'].trim()).toBe('\\chapter{Kapitel}\n\n\\section{Abschnitt}')
  expect(g.dateien['preamble.tex']).toContain('\\mathbb{R}')
})

test('Kurzer Aufsatz mit \\maketitle, auf Englisch', () => {
  const g = ableiten([{ pfad: 'a.tex', text: '\\documentclass{article}\n\\title{Secret \\\\ Waves}\\author{Ann Hidden \\and Bob Covert}\\date{\\today}\n\\begin{document}\n\\maketitle\nSecret prose.\n\\begin{abstract}Secret.\\end{abstract}\n\\section{Secret}\nHidden\n\\end{document}\nSecret' }], [])
  const t = g.dateien['main.tex']
  expect(t).not.toMatch(/secret|hidden|covert/i)
  expect(t).toContain('\\date{DD.MM.YYYY}')
  expect(t).toMatch(/\\maketitle\s+\\begin\{abstract\}\s+Your text goes here\.\s+\\end\{abstract\}\s+\\section\{Section\}/)
  expect(() => ableiten([{ pfad: 'x.tex', text: 'x' }], [])).toThrow()
})

test('Die Durchsicht zeigt, was noch zu lesen ist', () => {
  const g = ableiten(texte, []), alle = stellen(g.dateien), rest = alle.filter((s) => s.art === 'text').map((s) => s.text)
  expect(rest).toEqual(expect.arrayContaining(['Bachelorarbeit', 'vorgelegt von', 'Universität Musterstadt', 'Eidesstattliche Erklärung']))
  expect(rest).not.toContain('Hier steht dein Text.')
  for (const s of alle) expect(g.dateien[s.pfad].slice(s.von, s.bis)).toBe(s.text)
})

test('Eigene Befehle bleiben, und die Dateien liegen danach aufgeräumt', () => {
  const g = ableiten([
    { pfad: 'Arbeit/Meine Arbeit.tex', text: '\\documentclass{Arbeit/stil}\n\\input{Arbeit/kopf}\n\\graphicspath{{Arbeit/Bilder/}}\n\\begin{document}\n\\begin{titlepage}\n\\includegraphics{Deckblatt/Logo Uni.PNG}\\includegraphics[width=1cm]{Arbeit/Bilder/zwei/logo}\n\\end{titlepage}\n\\tableofcontents\n\\include{Arbeit/Teile/Geheimes Thema}\n\\printbibliography\n\\end{document}' },
    { pfad: 'Arbeit/kopf.tex', text: '\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\kapitel}[2]{\\chapter{#2}\\label{#1}}\n\\NewDocumentCommand{\\teil}{s O{x} m}{\\section{#3}}\n\\def\\stueck#1{\\subsection*{#1}}\n\\newcommand{\\wichtig}[1]{\\textbf{#1}}\n\\newenvironment{kasten}{\\begin{quote}}{\\end{quote}}\n\\addbibresource{Arbeit/Meier.bib}\n\\addbibresource{Arbeit/Huber.bib}' },
    { pfad: 'Arbeit/Teile/Geheimes Thema.tex', text: '\\kapitel{ch:geheim}{Geheim}\nText \\wichtig{geheim}\n\\teil[y]{Geheim}\n\\stueck{Geheim}\n\\kapitel{ch:geheim2}{Geheim}' },
    { pfad: 'Arbeit/Meier.bib', text: '' }, { pfad: 'Arbeit/Huber.bib', text: '' }, { pfad: 'Arbeit/stil.cls', text: '\\LoadClass{report}' },
  ], ['Arbeit/Bilder/Deckblatt/Logo Uni.PNG', 'Arbeit/Bilder/zwei/logo.pdf', 'Arbeit/Bilder/messung.png'], null, 'alle')
  expect(Object.keys(g.dateien).sort()).toEqual(['kapitel/kapitel-01.tex', 'kopf.tex', 'literatur.bib', 'main.tex', 'stil.cls'])
  expect(g.beilagen).toEqual({ 'bilder/Logo-Uni.PNG': 'Arbeit/Bilder/Deckblatt/Logo Uni.PNG', 'bilder/logo.pdf': 'Arbeit/Bilder/zwei/logo.pdf' })
  for (const da of ['\\documentclass{stil}', '\\input{kopf}', '\\graphicspath{{bilder/}}', '{bilder/Logo-Uni.PNG}', '[width=1cm]{bilder/logo}', '\\include{kapitel/kapitel-01}']) expect(g.dateien['main.tex']).toContain(da)
  expect(g.dateien['kopf.tex']).toBe('\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\kapitel}[2]{\\chapter{#2}\\label{#1}}\n\\NewDocumentCommand{\\teil}{s O{x} m}{\\section{#3}}\n\\def\\stueck#1{\\subsection*{#1}}\n\\newcommand{\\wichtig}[1]{\\textbf{#1}}\n\\newenvironment{kasten}{\\begin{quote}}{\\end{quote}}\n\\addbibresource{literatur.bib}\n')
  const befehle = g.dateien['kapitel/kapitel-01.tex'].split('\n').filter((z) => z.startsWith('\\'))
  expect(befehle).toEqual(['\\kapitel{kapitel-1}{Geheim}', '\\teil{Geheim}', '\\stueck{Geheim}', '\\kapitel{kapitel-2}{Geheim}'])
})

test('Zuerst nur ein Muster, danach genau die gewählten Überschriften ohne Text', () => {
  const teile = ['\\chapter{Vorwort}\nx', '\\chapter{Eins}\nx\n\\begin{figure}\\input{bild}\\end{figure}{\\small\\input{bild}}\\begin{spacing}{2}\\section{Eins a}\\end{spacing}', '\\chapter{Zwei}\nx\\thispagestyle{plain}\n\\section{Zwei a}\n\\subsection{Zwei aa}\n\\section{Zwei b}', '\\chapter{Drei}\n\\section{Drei a}\n\\subsection{Drei aa}']
  const projekt = [{ pfad: 'main.tex', text: '\\documentclass{report}\n\\usepackage[ngerman]{babel}\n\\begin{document}\n\\tableofcontents\n' + teile.map((_, i) => `\\input{k${i}}`).join('\n') + '\n\\appendix\n\\chapter{Daten}\n\\end{document}' }, ...teile.map((text, i) => ({ pfad: `k${i}.tex`, text: '% !TEX root = main.tex\n' + text })), { pfad: 'bild.tex', text: '\\begingroup x \\endgroup' }]
  const g = ableiten(projekt, [])
  expect(g.kapitel.map((k) => k.titel)).toEqual(['Vorwort', 'Eins', 'Eins a', 'Zwei', 'Zwei a', 'Zwei aa', 'Zwei b', 'Drei', 'Drei a', 'Drei aa', 'Daten'])
  expect(g.auswahl).toEqual([])
  expect(Object.keys(g.dateien).sort()).toEqual(['kapitel/kapitel-01.tex', 'main.tex'])
  expect(g.dateien['kapitel/kapitel-01.tex'].trim()).toBe('\\chapter{Kapitel}\n\n\\thispagestyle{plain}\n\n\\section{Abschnitt}')
  const anders = ableiten(projekt, [], null, [1, 10])
  expect(Object.keys(anders.dateien).sort()).toEqual(['kapitel/kapitel-01.tex', 'main.tex'])
  expect(anders.dateien['main.tex']).toContain('\\appendix\n\n\\chapter{Daten}')
  expect(anders.dateien['kapitel/kapitel-01.tex'].trim()).toBe('\\chapter{Eins}')
  const titel = ableiten([{ pfad: 'a.tex', text: '\\documentclass{article}\\begin{document}\\section{Der \\gls{fem}-Ansatz $x$\\label{a}\\footnote{Geheim}}Text\\end{document}' }], [], null, [0])
  expect(titel.dateien['main.tex']).toContain('\\section{Der fem-Ansatz $x$}\n\n\\end')
  expect(ableiten([{ pfad: 'a.tex', text: '\\documentclass{article}\\begin{document}\\maketitle\\end{document}' }], []).auswahl).toEqual([])
})

test('Jedes Datum wird zum Platzhalter', () => {
  const daten = ['12.5.26', '12. Mai 2026', '12.\\,5.\\,2026', '12.~Mai~2026', '3/12/2026', '2026-05-12', 'Mai 2026', '\\today', '\\DTMdate{2026-05-12}', 'May 12th, 2026', 'Kassel, 2026', '2026']
  const g = ableiten([{ pfad: 'a.tex', text: `\\documentclass{article}\\usepackage[ngerman]{babel}\\newcommand{\\Abgabe}{\\color{red}{DATUM}}\\newcommand{\\stand}{\\today}\\date{\\today}\n\\begin{document}\\begin{titlepage}\n${daten.map((d) => `Zeile \\\\ ${d} \\\\`).join('\n')}\nWiSe 2026/27\n\\end{titlepage}\\end{document}` }], [])
  const t = g.dateien['a.tex'] ?? g.dateien['main.tex'], seite = t.slice(t.indexOf('titlepage'))
  expect(seite.match(/TT\.MM\.JJJJ/g)).toHaveLength(daten.length)
  expect(seite.replace('WiSe 2026/27', '')).not.toMatch(/\d|Mai|today/)
  expect(t).toContain('\\newcommand{\\Abgabe}{TT.MM.JJJJ}\\newcommand{\\stand}{TT.MM.JJJJ}\\date{TT.MM.JJJJ}')
  expect(t).toContain('WiSe 2026/27')
})

test('Mehrere Verfasser, als Befehle und als Tabelle', () => {
  const g = ableiten([{ pfad: 'main.tex', text: '\\documentclass{article}\n\\usepackage[ngerman]{babel}\n\\newcommand{\\AutorEins}{Erika Geheim} \\newcommand{\\MatrEins}{471104}\n\\newcommand{\\autorB}{Otto Verdeckt}\n\\newcommand{\\BetreuerEins}{Prof. Klug}\n\\newcommand{\\Modul}{Messen}\n\\begin{document}\n\\begin{titlepage}\n\\begin{tabular}{lll}\n\\textbf{Verfasst von} & \\textbf{Matrikelnummer} & Fach \\\\\nUwe Heimlich & 4712 & Physik \\\\\nIna Still & 4713 & Chemie\n\\end{tabular}\n\\begin{tabular}{ll} Betreuung: & Prof. Klug \\\\ Semester: & WiSe 2026/27 \\end{tabular}\n\\end{titlepage}\n\\end{document}' }], [])
  const t = g.dateien['main.tex']
  expect(t).not.toMatch(/Geheim|Verdeckt|Heimlich|Still|471/)
  for (const da of ['Vorname Nachname & 0000000 & Physik', 'Vorname Nachname & 0000000 & Chemie', '{\\BetreuerEins}{Prof. Klug}', 'Betreuung: & Prof. Klug', '{\\Modul}{Messen}', 'WiSe 2026/27']) expect(t).toContain(da)
})
