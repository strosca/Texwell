// Was geprüft wird und welche Funde falsch sind. Reine Funktionen, ohne Oberfläche.
import type { Ignoriert } from '../../gemeinsam/rust'
import { ohneKommentare } from '../projekt/index'
import { fachwort, inListe } from './fachwoerter'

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
    ...Object.fromEntries(['\\qty{}{}', '\\qty[]{}{}', '\\SI{}{}', '\\SI[]{}{}', '\\unit{}', '\\si{}', '\\num{}', '\\SIlist{}{}', '\\SIlist[]{}{}', '\\qtylist{}{}', '\\qtylist[]{}{}', '\\numlist{}', '\\SIrange{}{}{}', '\\SIrange[]{}{}{}', '\\qtyrange{}{}{}', '\\qtyrange[]{}{}{}', '\\numrange{}{}', '\\ang{}', '\\ce{}', '\\texttt{}', '\\path{}', '\\acrshort{}', '\\acrfull{}', '\\acrlong{}', '\\ac{}', '\\DTMdate{}'].map((n) => [n, 'dummy'])),
    ...ignorieren('\\nocite{}', '\\lstinputlisting{}', '\\lstinputlisting[]{}', '\\lstset{}', '\\includestandalone{}', '\\includestandalone[]{}', '\\newacronym{}{}{}', '\\bibliographystyle{}'),
  },
  environments: ignorieren('axis', 'algorithmic', 'dmath', 'IEEEeqnarray', 'thebibliography', 'filecontents', 'tikzcd', 'forest', 'comment'),
}

/** Geschmacksfragen. Texwell meldet sie nur, wenn „Auch Stil prüfen“ an ist. */
const STIL = new Set(['Z_ANSTATT_T', 'F_ANSTATT_PH', 'EMPFOHLENE_GETRENNTSCHREIBUNG', 'GERMAN_WORD_REPEAT_BEGINNING_RULE', 'ENGLISH_WORD_REPEAT_BEGINNING_RULE', 'EINIGES', 'SEHR_SEHR_GUT', 'DE_DU_UPPER_LOWER'])

export const istRechtschreibung = (regel: string) => /SPELLER|MORFOLOGIK|HUNSPELL/.test(regel)

/** Verwirft Funde, die nur entstehen, weil LTeX+ Formeln und Befehle nicht sieht. */
export function stimmt(text: string, von: number, bis: number, regel: string, streng: boolean): boolean {
  if (!streng && STIL.has(regel)) return false
  // Mehrere Leerzeichen macht LaTeX ohnehin zu einem.
  if (regel === 'WHITESPACE_RULE') return false
  const stelle = text.slice(von, bis), davor = text.slice(Math.max(0, von - 200), von)
  // Dateinamen und Kennungen in eigenen Befehlen, etwa `\abbildung{skizze_b1.pdf}`.
  const ganz = /[^\s{}[\],]*$/.exec(davor)![0] + stelle + /^[^\s{}[\],]*/.exec(text.slice(bis, bis + 200))![0]
  if (/[^\\]_|\.(pdf|png|jpe?g|svg|eps|tex|csv|dat|txt|bib|m|py)$/i.test(ganz) && !/[$^]/.test(ganz)) return false
  // Im Vorspann stehen nur Bruchstücke wie Kopfzeilen. Dort zählt nur die Rechtschreibung.
  if (!istRechtschreibung(regel) && text.indexOf('\\begin{document}') > von) return false
  if (istRechtschreibung(regel)) {
    // Ein Befehl mittendrin: LTeX+ hat ihn für einen Teil des Wortes gehalten.
    if (/[\\{}$]/.test(stelle)) return false
    // Abkürzungen wie „RK4“ und Namen wie „TikZ“. „DIe“ bleibt ein Fehler.
    if (/^\p{Lu}{2,}s?$/u.test(stelle) || /\p{Ll}\p{Lu}/u.test(stelle)) return false
    if (fachwort(stelle)) return false
    // Tiefgestelltes wie `T_\text{hom}` und Anhängsel wie `$n$-te`.
    return !/[_^]\s*\{?\s*\\(text|mathrm|textrm|textnormal)\s*\{[^{}]*$/.test(davor) && !/\$-?$/.test(davor)
  }
  if (/[\\{}$]/.test(stelle)) return false
  // „FL-Stecker“: Eine Abkürzung mit Bindestrich ist weder Einheit noch fehlendes Leerzeichen.
  if (/^\p{Lu}{2,}-\p{Lu}\p{Ll}+$/u.test(stelle)) return false
  // Am Anfang von `\subtitle{…}` beginnt etwas Neues, auch wenn LTeX+ den Befehl nicht kennt.
  if (regel === 'DE_CASE' && /\{\s*$/.test(davor)) return false
  // Nach einer Formel oder Umgebung geht der Satz klein weiter.
  if (/^(DE_CASE|UPPERCASE_SENTENCE_START)$/.test(regel)) return !/(\\[a-zA-Z@]+\*?|\\\\|[}\]$]|\\\))\s*$/.test(davor)
  return true
}

/** Auch gebeugt: Wer „rücktreibend“ einträgt, meint „rücktreibender“ mit. Am Satzanfang darf Kleines groß sein. */
export const imWoerterbuch = (wort: string, buch: ReadonlySet<string>) => inListe(wort, buch)

const VORSILBE = /^(nicht|rück|quasi|pseudo|anti|mikro|makro|nano|multi|semi|super|sub|inter|selbst|photo|foto|opto|piezo|elektro|thermo|hydro|aero|mono|poly)(\p{Ll}{5,})$/iu
/**
 * Zusammengesetztes wie „Menger-Schwamm“ oder „nichtperiodisch“ ist richtig, wenn alle Teile es sind.
 * Nennt die Teile, nach denen man LTeX+ einzeln fragen muss. `null`: Das Wort lässt sich nicht zerlegen.
 */
export function wortteile(wort: string, buch: ReadonlySet<string>): string[] | null {
  const vor = VORSILBE.exec(wort)
  // `"=` ist in LaTeX ein Bindestrich, an dem weiter getrennt werden darf.
  const teile = /-|"[=~]/.test(wort) ? wort.split(/-|"[=~]/).filter(Boolean) : vor ? [/^\p{Lu}/u.test(wort) ? vor[2][0].toUpperCase() + vor[2].slice(1) : vor[2]] : []
  if (!teile.length || (!vor && teile.length < 2)) return null
  return teile.filter((t) => !/^(\p{L}|\d+|\p{Lu}+)$/u.test(t) && !fachwort(t) && !imWoerterbuch(t, buch))
}

/** Beschreibt eine einzelne Stelle so, dass sie auch nach Änderungen anderswo wiederzuerkennen ist. */
export function umfeld(text: string, von: number, bis: number, regel: string): Ignoriert {
  const wort = (t: RegExpExecArray | null) => t?.[0] ?? ''
  return {
    regel, stelle: text.slice(von, bis).replace(/\s+/g, ' '),
    davor: wort(/[\p{L}\d]+(?=[^\p{L}\d]*$)/u.exec(text.slice(Math.max(0, von - 80), von))),
    danach: wort(/[\p{L}\d]+/u.exec(text.slice(bis, bis + 80))),
  }
}
export const gleicheStelle = (a: Ignoriert, b: Ignoriert) => a.regel === b.regel && a.stelle === b.stelle && a.davor === b.davor && a.danach === b.danach
