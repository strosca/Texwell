// Sucht Namen, Nummern und Adressen, die noch nicht mit \private markiert sind. Nur Vorschläge: Es erkennt nicht alles.
import { argument, befehlAb, option } from '../layout/latex'
import { artVon, beschriftung, fragmente, MAIL, PLATZHALTER } from '../layout/persoenlich'
import type { Projekttext } from '../../gemeinsam/rust'

export type Fund = { wert: string; pfad: string }

const LEUTE = /^(erst|zweit|haupt)?(betreuer|gutachter|pruefer|supervisor|examiner|advisor|referent|korreferent|dozent|professor|prof|tutor)(in)?(eins|zwei|one|two)?$/i
const TITEL = String.raw`(?:(?:Prof|Dr|Dipl|Priv|PD)\b\.?(?:-[A-Z]\p{L}+\.?)?(?:[ ~]*(?:rer|nat|phil|med|habil|h|c|-?Ing)\.)*[ ~]*)`
const PERSON = new RegExp(String.raw`(?<![\p{L}\\])${TITEL}+(?:\p{Lu}(?:\.|[\p{L}]+(?:-\p{Lu}\p{L}+)?)[ ~]?){1,4}`, 'gu')
const MATRIKEL = /\bMatr(?:ikel)?[\p{L}.-]*[\s:~{}\\&]*(\d{5,})/giu

const ist = (t: string) => t.replace(/\\(?:textbf|textit|emph|textsc|large|Large|bfseries|itshape|thanks|newline|quad|qquad)\b/g, ' ').replace(/[{}]/g, '').replace(/~/g, ' ').replace(/\s+/g, ' ').trim().replace(/[,;:.]$/, '')
const brauchbar = (t: string) => t.length >= 3 && t.length <= 80 && /[\p{L}\d]{3}/u.test(t) && !/[#\\$=]|\b(Vor|Nach)name\b/.test(t) && !Object.values(PLATZHALTER).some((p) => Object.values(p).includes(t))

/** Bringt LaTeX den Befehl bei. Steht so auch in src-tauri/vorlagen. */
export const PRIVAT = '\\providecommand{\\private}[1]{#1} % Texwell: verbirgt Text vor Claude'

/** Was schon in `\private{…}` steht. */
export function marken(t: string): { /** Hier beginnt der Befehl. */ ab: number; von: number; bis: number; text: string }[] {
  return [...t.matchAll(/\\private(?![a-zA-Z@])[ \t]*(?=\{)/g)].flatMap((m) => {
    const a = argument(t, m.index + m[0].length)
    return a && a.text.trim() && !a.text.trim().startsWith('#') ? [{ ab: m.index, von: a.von, bis: a.bis - 1, text: a.text.trim() }] : []
  })
}

export function finden(texte: Projekttext[]): Fund[] {
  const funde = new Map<string, Fund>()
  for (const { pfad, text } of texte) {
    // In Quellen stehen fast nur Namen, und die sind veröffentlicht.
    if (!/\.(tex|ltx|cls|sty)$/i.test(pfad)) continue
    let t = text
    for (const m of marken(text)) t = t.slice(0, m.von) + ' '.repeat(m.bis - m.von) + t.slice(m.bis)
    const dazu = (roh: string, personen = false) => {
      const teile = personen ? roh.split(/\\and\b|\\\\|;|\bund\b|\band\b|&/) : [roh]
      for (const teil of teile.flatMap((s) => (personen && /\p{L} \p{L}.*,/u.test(s) ? s.split(',') : [s]))) {
        const wert = ist(teil)
        if (brauchbar(wert) && !funde.has(wert)) funde.set(wert, { wert, pfad })
      }
    }
    for (let i = t.indexOf('\\'); i >= 0 && i < t.length; i = t.indexOf('\\', i)) {
      const b = befehlAb(t, i)
      i = b.bis
      const def = /^((re)?new|provide)command\*?$|^def$/.test(b.name) ? /^\s*\{?\s*\\([a-zA-Z@]+)\s*\}?/.exec(t.slice(b.bis, b.bis + 80)) : null
      const name = def?.[1] ?? b.name, art = artVon(name), leute = LEUTE.test(name)
      if (!leute && art !== 'name' && art !== 'nachname' && art !== 'matrikel' && art !== 'kontakt') continue
      const ab = b.bis + (def?.[0].length ?? 0), a = argument(t, option(t, ab)?.bis ?? ab)
      if (a) dazu(a.text, art === 'name' || leute)
    }
    for (const m of t.matchAll(/\bpdfauthor\s*=\s*(\{[^{}]*\}|[^,\n}]*)/g)) dazu(m[1], true)
    for (const m of t.matchAll(MAIL)) dazu(m[0])
    for (const m of t.matchAll(MATRIKEL)) dazu(m[1])
    for (const m of t.matchAll(PERSON)) dazu(m[0])
    // Deckblatt und Erklärung: was hinter „Name:“, „Betreuer:“ und Ähnlichem steht.
    const beginn = /\\begin\s*\{document\}/.exec(t)
    if (!/\.(tex|ltx)$/i.test(pfad) || (!beginn && /\\(usepackage|RequirePackage|chapter|section)\b/.test(t))) continue
    let offen = false
    for (const f of fragmente(t, beginn ? beginn.index + beginn[0].length : 0)) {
      const doppel = /^([^:]{2,60}:)\s*(\S[^]*)$/.exec(f.text), gilt = (s: string) => { const art = beschriftung(s); return !!art && art !== 'titel' && art !== 'datum' }
      if (doppel && beschriftung(doppel[1])) { if (gilt(doppel[1])) dazu(doppel[2], true); offen = false; continue }
      if (beschriftung(f.text)) { offen = gilt(f.text); continue }
      // Eine andere Beschriftung: Der Wert dazwischen steckte in einem Befehl.
      if (offen && f.text.length < 80 && !/:\s*$/.test(f.text)) dazu(f.text, true)
      offen = false
    }
  }
  // „Erika Muster“ steckt schon in „Prof. Dr. Erika Muster“.
  const alle = [...funde.values()]
  return alle.filter((f) => !alle.some((g) => g !== f && enthaelt(g.wert, f.wert)))
}

const glatt = (t: string) => t.toLowerCase().replace(/[~\s]+/g, ' ').trim()
export const enthaelt = (ganz: string, teil: string) => ` ${glatt(ganz)} `.includes(` ${glatt(teil)} `)
/** Was weder markiert noch in einer der Listen ist. */
export const unentschieden = (funde: Fund[], bekannt: string[], abgelehnt: string[]) =>
  funde.filter((f) => !bekannt.some((b) => enthaelt(b, f.wert)) && !abgelehnt.includes(f.wert))
