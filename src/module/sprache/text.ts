// Was geprüft wird und welche Funde falsch sind. Reine Funktionen, ohne Oberfläche.
import { ohneKommentare } from '../projekt/index'

export const SPRACHEN = { 'de-DE': 'Deutsch', 'de-AT': 'Deutsch (Österreich)', 'de-CH': 'Deutsch (Schweiz)', 'en-US': 'Englisch (USA)', 'en-GB': 'Englisch (Großbritannien)' }
export type Sprache = keyof typeof SPRACHEN
/** `aus`: hier nicht prüfen, etwa weil das Dokument in einer anderen Sprache geschrieben ist. */
export type Sprachwahl = Sprache | 'aus'

const NAMEN: Record<string, Sprache> = {
  german: 'de-DE', ngerman: 'de-DE', germanb: 'de-DE', deutsch: 'de-DE', austrian: 'de-AT', naustrian: 'de-AT', swissgerman: 'de-CH', nswissgerman: 'de-CH',
  english: 'en-US', american: 'en-US', usenglish: 'en-US', british: 'en-GB', ukenglish: 'en-GB',
}
const BABEL = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{\s*babel\s*\}/g

/** Hauptsprache eines Dokuments aus `babel` oder `polyglossia`, sonst nach häufigen Wörtern. */
export function spracheErkennen(haupt: string): Sprachwahl {
  const rein = ohneKommentare(haupt)
  const poly = /\\set(?:default|main)language\s*(?:\[([^\]]*)\])?\s*\{\s*(\w+)\s*\}/.exec(rein)
  if (poly) return /variant\s*=\s*(british|uk)/.test(poly[1] ?? '') ? 'en-GB' : (NAMEN[poly[2].toLowerCase()] ?? 'aus')
  const babel = [...rein.matchAll(BABEL)].pop()
  if (babel) {
    const optionen = (t = '') => t.split(',').map((o) => o.trim()).filter(Boolean)
    const main = optionen(babel[1]).find((o) => /^main\s*=/.test(o))?.split('=')[1].trim()
    const letzte = main ?? optionen(babel[1]).filter((o) => !o.includes('=')).pop()
    if (letzte) return NAMEN[letzte.toLowerCase()] ?? 'aus'
    // Ohne eigene Optionen nimmt babel die Sprache aus der Dokumentklasse.
    const klasse = optionen(/\\documentclass\s*\[([^\]]*)\]/.exec(rein)?.[1]).filter((o) => o.toLowerCase() in NAMEN).pop()
    if (klasse) return NAMEN[klasse.toLowerCase()]
  }
  const zahl = (woerter: string) => rein.match(new RegExp(`(?<![\\\\\\p{L}])(${woerter})(?!\\p{L})`, 'giu'))?.length ?? 0
  return zahl('the|and|of|is|are|with|this') > zahl('der|die|das|und|ist|mit|ein|eine|wird') ? 'en-US' : 'de-DE'
}

/** Fließtext, keine Pakete und keine reine Vorspann-Datei. */
export const zuPruefen = (pfad: string, text: string) => {
  if (!/\.(tex|ltx)$/i.test(pfad)) return false
  const rein = ohneKommentare(text)
  return /\\begin\s*\{document\}/.test(rein) || !/\\(documentclass|usepackage|RequirePackage)\b/.test(rein)
}

/** Macht den Text für LTeX+ passend. Jede Stelle bleibt, wo sie war. */
export function vorbereiten(text: string, sprache: Sprachwahl): string {
  // Sonst stellte LTeX+ die Sprache danach um. Welche gilt, bestimmt Texwell.
  const ohne = text.replace(BABEL, (t) => t.replace(/[^\n]/g, ' '))
  if (sprache !== 'en-GB') return ohne
  return ohne.replace(/(\\(?:foreignlanguage|selectlanguage|begin\s*\{otherlanguage\*?\})\s*\{)english(?=\})/g, '$1british')
}

const ignorieren = (...namen: string[]) => Object.fromEntries(namen.map((n) => [n, 'ignore']))
/** Befehle und Umgebungen, deren Inhalt LTeX+ sonst für Text hält. */
export const LATEX = {
  commands: {
    ...Object.fromEntries(['\\qty{}{}', '\\qty[]{}{}', '\\SI{}{}', '\\SI[]{}{}', '\\unit{}', '\\si{}', '\\num{}', '\\ang{}', '\\ce{}', '\\texttt{}', '\\path{}', '\\acrshort{}', '\\acrfull{}', '\\acrlong{}', '\\ac{}', '\\DTMdate{}'].map((n) => [n, 'dummy'])),
    ...ignorieren('\\nocite{}', '\\lstinputlisting{}', '\\lstinputlisting[]{}', '\\lstset{}', '\\includestandalone{}', '\\includestandalone[]{}', '\\newacronym{}{}{}', '\\bibliographystyle{}'),
  },
  environments: ignorieren('axis', 'algorithmic', 'dmath', 'IEEEeqnarray', 'thebibliography', 'filecontents', 'tikzcd', 'forest', 'comment'),
}

/** Geschmacksfragen. Texwell meldet sie nur, wenn „Auch Stil prüfen“ an ist. */
const STIL = new Set(['Z_ANSTATT_T', 'F_ANSTATT_PH', 'EMPFOHLENE_GETRENNTSCHREIBUNG', 'GERMAN_WORD_REPEAT_BEGINNING_RULE', 'ENGLISH_WORD_REPEAT_BEGINNING_RULE', 'EINIGES', 'SEHR_SEHR_GUT'])

export const istRechtschreibung = (regel: string) => /SPELLER|MORFOLOGIK|HUNSPELL/.test(regel)

/** Verwirft Funde, die nur entstehen, weil LTeX+ Formeln und Befehle nicht sieht. */
export function stimmt(text: string, von: number, bis: number, regel: string, streng: boolean): boolean {
  if (!streng && STIL.has(regel)) return false
  const stelle = text.slice(von, bis), davor = text.slice(Math.max(0, von - 200), von)
  if (istRechtschreibung(regel)) {
    // Tiefgestelltes wie `T_\text{hom}` und Anhängsel wie `$n$-te`.
    return !/[_^]\s*\{?\s*\\(text|mathrm|textrm|textnormal)\s*\{[^{}]*$/.test(davor) && !/\$-?$/.test(davor)
  }
  if (/[\\{}$]/.test(stelle)) return false
  // Nach einer Formel oder Umgebung geht der Satz klein weiter.
  if (/^(DE_CASE|UPPERCASE_SENTENCE_START)$/.test(regel)) return !/(\\[a-zA-Z@]+\*?|\\\\|[}\]$]|\\\))\s*$/.test(davor)
  return true
}

/** Am Satzanfang steht ein Wort groß, im Wörterbuch vielleicht klein. */
export const imWoerterbuch = (wort: string, buch: Set<string>) => buch.has(wort) || buch.has(wort[0]?.toLowerCase() + wort.slice(1))
