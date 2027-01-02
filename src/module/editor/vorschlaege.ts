// Vervollständigung für Befehle, Umgebungen, Dateien, \ref und \cite.
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { useKompilieren } from '../kompilieren/kompilieren'
import { labels, quellen } from '../projekt/index'
import { useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { melden } from '../../gemeinsam/meldung'
import { definitionSichern } from '../privat/privat'
import type { Eintrag } from '../../gemeinsam/rust'
import { kleinbild } from './pfade'
import { befehle, type Befehl } from './verweise'

const mitArgument = 'section subsection subsubsection chapter part paragraph caption label ref eqref pageref autoref cref cite textcite parencite autocite footnote input include includegraphics usepackage documentclass addbibresource bibliography bibliographystyle title author date textbf textit texttt textsc emph underline mathrm mathbf mathbb mathcal text sqrt hat bar vec tilde dot ddot overline url operatorname boldsymbol hspace vspace enquote qty unit num SI caption* section* subsection* chapter*'.split(' ')
const ohneArgument = 'item maketitle tableofcontents listoffigures listoftables printbibliography newpage clearpage centering noindent hline toprule midrule bottomrule appendix textwidth linewidth columnwidth today LaTeX TeX ldots cdots dots quad qquad alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega cdot times pm mp leq geq neq approx equiv sim propto infty partial nabla sum prod int oint lim sin cos tan log ln exp min max sup inf det dim ker in notin subset subseteq supset cup cap setminus emptyset forall exists neg land lor to rightarrow leftarrow Rightarrow Leftarrow Leftrightarrow mapsto left right langle rangle hbar ell Re Im perp parallel circ bullet star ast oplus otimes small footnotesize large Large huge bfseries itshape'.split(' ')
const privat = snippetCompletion('\\private{#{}}', { label: '\\private', detail: 'vor Claude verbergen', type: 'function' })
const BEFEHLE: Completion[] = [
  { ...privat, apply: (view, c, von, bis) => { if (typeof privat.apply === 'function') privat.apply(view, c, von, bis); void definitionSichern().catch(melden) } },
  ...mitArgument.map((b) => snippetCompletion(`\\${b}{#{}}`, { label: `\\${b}`, type: 'function', boost: 1 })),
  ...ohneArgument.map((b) => ({ label: `\\${b}`, type: 'keyword' })),
  snippetCompletion('\\frac{#{1}}{#{2}}', { label: '\\frac', type: 'function', boost: 1 }),
  snippetCompletion('\\begin{#{1:umgebung}}\n\t#{2}\n\\end{#{1:umgebung}}', { label: '\\begin', type: 'function', boost: 3 }),
  snippetCompletion('\\begin{figure}[htbp]\n\t\\centering\n\t\\includegraphics[width=0.8\\textwidth]{#{1}}\n\t\\caption{#{2}}\n\t\\label{fig:#{3}}\n\\end{figure}', { label: '\\figure', detail: 'Bild einfügen', type: 'function' }),
  snippetCompletion('\\begin{table}[htbp]\n\t\\centering\n\t\\caption{#{1}}\n\t\\label{tab:#{2}}\n\t\\begin{tabular}{#{3:ll}}\n\t\t#{4} & \\\\\n\t\\end{tabular}\n\\end{table}', { label: '\\table', detail: 'Tabelle einfügen', type: 'function' }),
  snippetCompletion('\\newcommand{\\\\#{1}}{#{2}}', { label: '\\newcommand', type: 'function' }),
  snippetCompletion('\\href{#{1}}{#{2}}', { label: '\\href', type: 'function' }),
]
const UMGEBUNGEN = 'document figure table tabular tabularx itemize enumerate description equation equation* align align* gather gather* multline cases matrix pmatrix bmatrix vmatrix array abstract quote quotation center flushleft flushright minipage verbatim lstlisting theorem lemma proof definition corollary remark example tikzpicture subfigure frame split aligned appendix thebibliography titlepage longtable wrapfigure'.split(' ')
const PAKETE = 'amsmath amssymb amsthm mathtools siunitx babel inputenc fontenc fontspec geometry graphicx xcolor hyperref cleveref booktabs tabularx longtable multirow caption subcaption float wrapfig csquotes biblatex natbib enumitem microtype setspace fancyhdr titlesec listings minted tikz pgfplots pdfpages url todonotes lmodern parskip physics bm nicefrac acronym glossaries algorithm2e tcolorbox'.split(' ')
const KLASSEN = 'article report book scrartcl scrreprt scrbook beamer letter scrlttr2 memoir standalone IEEEtran'.split(' ')

const BILD = /\.(pdf|png|jpe?g|svg)$/i
const flach = (liste: Eintrag[]): string[] => liste.flatMap((e) => (e.kinder ? flach(e.kinder) : [e.pfad]))

/** Dateien im Projekt, geschrieben ab dem Ordner der Hauptdatei. */
function dateien(muster: RegExp, ohneEndung: boolean): Completion[] {
  const haupt = useKompilieren.getState().haupt ?? ''
  const ordner = haupt.includes('/') ? haupt.slice(0, haupt.lastIndexOf('/') + 1) : ''
  return flach(useProjekt.getState().baum).filter((p) => muster.test(p)).map((p) => {
    let pfad = ordner ? (p.startsWith(ordner) ? p.slice(ordner.length) : '../'.repeat(ordner.split('/').length - 1) + p) : p
    if (ohneEndung) pfad = pfad.replace(/\.[^./]+$/, '')
    return { label: pfad, type: 'text', info: BILD.test(p) ? async () => { const b = await kleinbild(p).catch(() => null); return b && { dom: b.dom, destroy: b.weg } } : undefined }
  })
}

type Eintraege = (Completion & { suche?: string })[]
/** Mit `true` sucht Texwell selbst: Jedes getippte Wort muss irgendwo in `suche` stehen. */
type Fall = [RegExp, (c: CompletionContext) => Eintraege | Promise<Eintraege>, boolean?]
const vereinfacht = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase()
export function passende<T extends { label: string; suche?: string }>(liste: T[], getippt: string): T[] {
  const worte = vereinfacht(getippt).split(/\s+/).filter(Boolean)
  const treffer = liste.filter((q) => { const t = vereinfacht(q.suche ?? q.label); return worte.every((w) => t.includes(w)) })
  // Wer das Kürzel tippt, will es oben sehen.
  const vorn = (q: T) => (worte[0] && vereinfacht(q.label).startsWith(worte[0]) ? 0 : 1)
  return treffer.sort((a, b) => vorn(a) - vorn(b))
}
const nurNamen = (namen: string[], type: string): Completion[] => namen.map((label) => ({ label, type }))
const FAELLE: Fall[] = [
  [/\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?\s*(?:\[[^\]]*\]\s*){0,2}\{[^}]*$/, async () =>
    quellen(await texte()).map((q) => ({
      label: q.schluessel, type: 'constant', detail: [q.autor.split(/ and /i)[0].split(',')[0], q.jahr].filter(Boolean).join(' '), info: q.titel || undefined,
      suche: `${q.schluessel} ${q.autor} ${q.titel} ${q.jahr}`,
    })), true],
  [/\\(?:[a-zA-Z]*ref|hyperref\s*\[[^\]]*\]|crefrange)\*?\s*\{[^}]*$/, async () => {
    const einmal = new Map(labels(await texte()).map((l) => [l.name, l.pfad]))
    return [...einmal].map(([label, pfad]) => ({ label, type: 'variable', detail: pfad.split('/').pop() }))
  }],
  [/\\(?:input|include|includeonly|subfile)\s*\{[^}]*$/, () => dateien(/\.tex$/i, true)],
  [/\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => dateien(/\.(pdf|png|jpe?g|eps)$/i, false)],
  [/\\includesvg\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => dateien(/\.svg$/i, false)],
  [/\\includepdf\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => dateien(/\.pdf$/i, false)],
  [/\\(?:lstinputlisting|verbatiminput)\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => dateien(/./, false)],
  [/\\addbibresource\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => dateien(/\.bib$/i, false)],
  [/\\bibliography\s*\{[^}]*$/, () => dateien(/\.bib$/i, true)],
  [/\\usepackage\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => nurNamen(PAKETE, 'class')],
  [/\\documentclass\s*(?:\[[^\]]*\]\s*)?\{[^}]*$/, () => nurNamen(KLASSEN, 'class')],
]

/** Ein Pfad ohne bekannten Befehl davor, etwa in pgfplots: `table {daten/` */
const LOSER_PFAD = /\{([^{}\\\s,=]*\/)[^{}\\\s,=]*$/

/** Steckt hinter einem eigenen Befehl ein bekannter, gelten dessen Vorschläge: `\newcommand{\bild}[1]{\includegraphics{#1}}`. */
export function dahinter(davor: string, eigene: Befehl[]): string | null {
  const m = /\\([a-zA-Z@]+)\*?((?:\s*\[[^\]]*\])*)((?:\s*\{[^{}]*\})*)\s*\{([^{}]*)$/.exec(davor), b = m && eigene.findLast((e) => e.name === m[1])
  if (!m || !b) return null
  const nr = b.freiwillig + (m[3].match(/\{/g) ?? []).length + 1, stelle = b.inhalt.search(new RegExp(`#${nr}(?!\\d)`))
  return stelle < 0 ? null : b.inhalt.slice(0, stelle) + m[4]
}

/** Eigene Befehle des Projekts. Hinter dem Namen steht, was sie einsetzen. */
export function eigeneBefehle(liste: Befehl[]): Completion[] {
  return [...new Map(liste.filter((b) => !b.name.includes('@')).map((b) => [b.name, b])).values()].map((b) => {
    const kurz = b.inhalt.replace(/\s+/g, ' ').trim(), klammern = Array.from({ length: b.zahl }, (_, i) => `{#{${i + 1}}}`).join('')
    const wie = { label: `\\${b.name}`, type: b.zahl ? 'function' : 'variable', boost: 2, detail: kurz.length > 42 ? `${kurz.slice(0, 40)} …` : kurz || undefined }
    return b.zahl ? snippetCompletion(`\\${b.name}${klammern}`, wie) : wie
  })
}

export async function vorschlaege(c: CompletionContext): Promise<CompletionResult | null> {
  const zeile = c.state.doc.lineAt(c.pos)
  const davor = zeile.text.slice(0, c.pos - zeile.from)
  if (/(^|[^\\])%/.test(davor)) return null

  const umgebung = /\\(begin|end)\s*\{([^}\s]*)$/.exec(davor)
  if (umgebung) {
    const oeffnet = umgebung[1] === 'begin'
    const einzug = /^\s*/.exec(zeile.text)![0]
    const eigene = (await texte()).flatMap((t) => [...t.text.matchAll(/\\(?:newenvironment|newtheorem)\*?\s*\{([^}]+)\}/g)].map((m) => m[1]))
    return {
      from: c.pos - umgebung[2].length,
      validFor: /^[\w*]*$/,
      options: [...new Set([...eigene, ...UMGEBUNGEN])].map((name) => ({
        label: name, type: 'type',
        apply: (view, _, from, to) => {
          const klammer = view.state.sliceDoc(to, to + 1) === '}'
          // Nur ein frisch getipptes \begin am Zeilenende bekommt sein \end dazu.
          const frisch = oeffnet && !view.state.doc.lineAt(to).text.slice(to - zeile.from + (klammer ? 1 : 0)).trim()
          const kopf = `${name}}`
          const insert = frisch ? `${kopf}\n${einzug}\t\n${einzug}\\end{${name}}` : kopf
          view.dispatch({ changes: { from, to: klammer ? to + 1 : to, insert }, selection: { anchor: from + kopf.length + (frisch ? einzug.length + 2 : 0) }, userEvent: 'input.complete' })
        },
      })),
    }
  }

  const eigene = /\\[a-zA-Z@]*\*?(?:\s*[[{]|$)/.test(davor) ? befehle(await texte()) : []
  if (c.aborted) return null
  const innen = dahinter(davor, eigene), loser = LOSER_PFAD.exec(davor)
  const faelle: Fall[] = loser ? [...FAELLE, [LOSER_PFAD, () => dateien(/./, false).filter((d) => d.label.startsWith(loser[1]))]] : FAELLE
  for (const [muster, holen, selbst] of faelle) {
    const treffer = muster.exec(davor) ?? (innen && muster.exec(innen))
    if (!treffer) continue
    const wort = /[^{,]*$/.exec(davor)![0].trimStart()
    const options = await holen(c)
    if (!options.length) return null
    if (selbst) {
      const treffer = passende(options, wort)
      return c.aborted || !treffer.length ? null : { from: c.pos - wort.length, options: treffer, filter: false }
    }
    return c.aborted ? null : { from: c.pos - wort.length, options, validFor: /^[^{},]*$/ }
  }
  const befehl = /\\[a-zA-Z]*\*?$/.exec(davor)
  // Nach \\ (Zeilenumbruch) beginnt kein Befehl.
  if (!befehl || (befehl[0] === '\\' && /(^|[^\\])(\\\\)+$/.test(davor)) || (befehl[0].length < 2 && !c.explicit && befehl[0] !== '\\')) return null
  const mit = eigeneBefehle(eigene)
  return { from: c.pos - befehl[0].length, options: [...mit, ...BEFEHLE.filter((b) => !mit.some((m) => m.label === b.label))], validFor: /^\\[a-zA-Z]*\*?$/ }
}
