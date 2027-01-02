// Eigene Befehle, Labels und Quellen: was im Projekt festgelegt ist und wo. Reine Funktionen, ohne Oberfläche.
import type { Projekttext } from '../../gemeinsam/rust'
import { argument, option } from '../layout/latex'

/** Eine Stelle in einer Datei. `von` und `bis` zählen in der Zeile. */
export type Ort = { pfad: string; zeile: number; von: number; bis: number }
/** `zahl`: Argumente in geschweiften Klammern, `freiwillig`: davor in eckigen. */
export type Befehl = Ort & { name: string; zahl: number; freiwillig: number; inhalt: string }

const LATEX = /\.(tex|ltx|sty|cls|tikz)$/i
const DEFINITION = /\\(?:(newcommand|renewcommand|providecommand|DeclareRobustCommand)|(DeclareMathOperator)|((?:New|Renew|Provide|Declare)DocumentCommand)|([gex]?def)|let)\*?\s*\{?\s*\\([a-zA-Z@]+)[ \t]*\}?/g

function ort(pfad: string, text: string, von: number, bis: number): Ort {
  const anfang = text.lastIndexOf('\n', von - 1) + 1
  return { pfad, zeile: text.slice(0, anfang).split('\n').length, von: von - anfang, bis: bis - anfang }
}
const imKommentar = (text: string, i: number) => /(^|[^\\])(\\\\)*%/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i))

export function befehle(texte: Projekttext[]): Befehl[] {
  const liste: Befehl[] = []
  for (const { pfad, text } of texte) {
    if (!LATEX.test(pfad)) continue
    for (const m of text.matchAll(DEFINITION)) {
      if (imKommentar(text, m.index)) continue
      const name = m[5], ab = m.index + m[0].length, beiName = m.index + m[0].lastIndexOf(name)
      let zahl = 0, freiwillig = 0, inhalt = ''
      if (m[1]) {
        const o = option(text, ab), n = Number(o?.text) || 0, vorgabe = o && n ? option(text, o.bis) : null
        freiwillig = vorgabe ? 1 : 0
        zahl = n - freiwillig
        inhalt = argument(text, vorgabe?.bis ?? o?.bis ?? ab)?.text ?? ''
      } else if (m[2]) inhalt = argument(text, ab)?.text ?? ''
      else if (m[3]) {
        const a = argument(text, ab), arten = a?.text.replace(/\{[^{}]*\}/g, '') ?? ''
        zahl = (arten.match(/m/g) ?? []).length
        freiwillig = (arten.match(/[oOsdD]/g) ?? []).length
        inhalt = (a && argument(text, a.bis)?.text) ?? ''
      } else if (m[4]) {
        const d = /^(?:#\d)*/.exec(text.slice(ab))![0]
        zahl = d.length / 2
        inhalt = argument(text, ab + d.length)?.text ?? ''
      }
      liste.push({ name, zahl, freiwillig, inhalt, ...ort(pfad, text, beiName - 1, beiName + name.length) })
    }
  }
  return liste
}

/** Was in einer Zeile anklickbar sein könnte: ein Befehl, ein Label in `\ref` oder eine Quelle in `\cite`. */
export type Verweis = { art: 'befehl' | 'label' | 'quelle'; name: string; von: number; bis: number }
export function verweisBei(zeile: string, spalte: number): Verweis | null {
  if (imKommentar(zeile, spalte)) return null
  for (const m of zeile.matchAll(/\\([a-zA-Z@]+)/g)) {
    const bis = m.index + m[0].length
    if (spalte >= m.index && spalte <= bis) return { art: 'befehl', name: m[1], von: m.index, bis }
  }
  for (const m of zeile.matchAll(/\\(?:[a-zA-Z]*(cite)[a-zA-Z]*|[a-zA-Z]*ref)\*?\s*(?:\[[^\]]*\]\s*){0,2}\{([^{}]*)\}/g)) {
    let von = m.index + m[0].length - 1 - m[2].length
    for (const teil of m[2].split(',')) {
      const name = teil.trim(), ab = von + teil.length - teil.trimStart().length
      if (name && spalte >= ab && spalte <= ab + name.length) return { art: m[1] ? 'quelle' : 'label', name, von: ab, bis: ab + name.length }
      von += teil.length + 1
    }
  }
  return null
}

/** Wo der Verweis festgelegt ist. Bei mehreren zählt die letzte, wie in LaTeX. */
export function ziel(v: Verweis, texte: Projekttext[]): Ort | null {
  if (v.art === 'befehl') return befehle(texte).findLast((b) => b.name === v.name) ?? null
  const name = v.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const muster = v.art === 'label' ? new RegExp(`\\\\label\\s*\\{\\s*(${name})\\s*\\}|\\blabel\\s*=\\s*\\{?(${name})(?=[},\\]\\s])`, 'g') : null
  for (const { pfad, text } of texte) {
    const bib = /\.bib$/i.test(pfad)
    if (v.art === 'label' && bib) continue
    for (const m of text.matchAll(muster ?? (bib ? new RegExp(`^[ \\t]*@\\w+\\s*[{(]\\s*(${name})\\s*,`, 'gm') : new RegExp(`\\\\bibitem\\s*(?:\\[[^\\]]*\\])?\\s*\\{(${name})\\}`, 'g')))) {
      if (!bib && imKommentar(text, m.index)) continue
      const von = m.index + m[0].lastIndexOf(v.name)
      return ort(pfad, text, von, von + v.name.length)
    }
  }
  return null
}
