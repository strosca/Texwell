// Überschriften eines Dokuments, auch aus eingebundenen Dateien. Reine Funktionen, ohne Oberfläche.
import type { Projekttext } from '../../gemeinsam/rust'
import { argument, ohneBefehlsinhalt, option, ueberschriftbefehle, type Kopfbefehl } from '../layout/latex'
import { kandidaten } from './pfadsuche'

/** `nummer` wie im PDF, etwa „1.2.3“. Leer, wenn LaTeX dort keine setzt. */
export type Punkt = { titel: string; tiefe: number; zeile: number; pfad: string; nummer: string }

const EBENEN = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph']
/** KOMA-Script: Überschriften ohne Nummer. */
const OHNE_NUMMER: Record<string, string> = { addpart: 'part', addchap: 'chapter', addsec: 'section' }
const STELLE = [
  String.raw`\\(?<ebene>part|chapter|section|subsection|subsubsection|paragraph|addpart|addchap|addsec)(?<stern>\*?)\s*(?:\[[^\]]*\])?\s*\{`,
  String.raw`\\(?:input|include|subfile)\s*\{(?<datei>[^{}]+)\}`,
  String.raw`\\(?:sub)?(?:import|inputfrom|includefrom)\*?\s*\{(?<ordner>[^{}]*)\}\s*\{(?<darin>[^{}]+)\}`,
  String.raw`\\(?<teil>appendix|frontmatter|mainmatter|backmatter)(?![a-zA-Z])`,
  String.raw`\\(?<wie>setcounter|addtocounter)\s*\{(?<zaehler>\w+)\}\s*\{\s*(?<wert>-?\d+)\s*\}`,
  String.raw`\\counterwithout\*?\s*\{(?<frei>\w+)\}`,
  String.raw`\\renewcommand\*?\s*\{?\s*\\the(?<name>part|chapter|section|subsection|subsubsection|paragraph)\s*\}?\s*\{(?<form>(?:[^{}]|\{[^{}]*\})*)\}`,
  String.raw`\\documentclass\s*(?:\[[^\]]*\])?\s*\{(?<klasse>\w+)`,
].join('|')

type Ereignis = { punkt?: Omit<Punkt, 'nummer'>; gruppen: Record<string, string | undefined> }

function titelAb(zeile: string, anfang: number) {
  let klammern = 1, ende = anfang
  for (; ende < zeile.length && klammern; ende++) {
    if (zeile[ende] === '\\') ende++
    else if (zeile[ende] === '{') klammern++
    else if (zeile[ende] === '}') klammern--
  }
  return zeile.slice(anfang, klammern ? ende : ende - 1).replace(/\\[a-zA-Z]+\s*|[{}]/g, '').replace(/~/g, ' ').trim() || 'Ohne Titel'
}

function roemisch(n: number) {
  let aus = ''
  for (const [wert, zeichen] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) for (; n >= wert; n -= wert) aus += zeichen
  return aus
}
const SCHREIBWEISE: Record<string, (n: number) => string> = {
  arabic: String, Roman: roemisch, roman: (n) => roemisch(n).toLowerCase(),
  Alph: (n) => (n > 0 && n < 27 ? String.fromCharCode(64 + n) : String(n)), alph: (n) => (n > 0 && n < 27 ? String.fromCharCode(96 + n) : String(n)),
}

/** Zählt mit wie LaTeX: Anhang, Vorspann, Sternformen, `secnumdepth` und umgestellte Zähler. */
function nummerieren(liste: Ereignis[]): Punkt[] {
  const kapitel = liste.some((e) => e.punkt && e.gruppen.ebene === 'chapter')
  const werte: Record<string, number> = { secnumdepth: kapitel ? 2 : 3 }, formen: Record<string, string> = {}, frei = new Set<string>()
  let anhang = false, rand = false
  const w = (e: string) => werte[e] ?? 0
  const nummer = (ebene: string): string => {
    const eigene = formen[ebene]?.replace(/\\(arabic|roman|Roman|alph|Alph)\s*\{(\w+)\}/g, (_, art: string, z: string) => SCHREIBWEISE[art](w(z))).replace(/\\the(part|chapter|section|subsection|subsubsection|paragraph)(?![a-zA-Z])\s*/g, (_, e: string) => (e === ebene ? '' : nummer(e))).replace(/[{}]/g, '')
    if (eigene !== undefined && !/[\\@]/.test(eigene)) return eigene.trim()
    const i = EBENEN.indexOf(ebene), oberste = ebene === (kapitel ? 'chapter' : 'section')
    if (ebene === 'part') return roemisch(w(ebene))
    if (oberste) return SCHREIBWEISE[anhang ? 'Alph' : 'arabic'](w(ebene))
    return frei.has(ebene) ? String(w(ebene)) : `${nummer(EBENEN[i - 1])}.${w(ebene)}`
  }
  return liste.flatMap(({ punkt, gruppen: g }) => {
    if (g.teil) {
      if (g.teil === 'appendix') { anhang = true; werte.chapter = werte.section = 0; if (kapitel) delete formen.chapter; else delete formen.section }
      else rand = g.teil !== 'mainmatter'
    } else if (g.zaehler) werte[g.zaehler] = Number(g.wert) + (g.wie === 'addtocounter' ? w(g.zaehler) : 0)
    else if (g.frei) frei.add(g.frei)
    else if (g.name) formen[g.name] = g.form ?? ''
    else if (g.klasse === 'memoir') werte.secnumdepth = 1
    if (!punkt) return []
    const ebene = g.ebene!, i = EBENEN.indexOf(ebene)
    // Die Zählung von LaTeX beginnt bei -1 für Teile, ein Kapitel ist 0. In Aufsätzen ist auch ein Teil 0.
    const mit = !g.stern && (ebene === 'part' && !kapitel ? 0 : i - 1) <= w('secnumdepth') && !(rand && ebene === 'chapter')
    if (!mit) return [{ ...punkt, nummer: '' }]
    werte[ebene] = w(ebene) + 1
    // Teile setzen nichts zurück, Kapitel zählen darüber hinweg weiter.
    if (ebene !== 'part') for (const [n, e] of EBENEN.entries()) if (n > i && !(frei.has(e) && n === i + 1)) werte[e] = 0
    return [{ ...punkt, nummer: nummer(ebene) }]
  })
}

/** Leert, was LaTeX überliest. Die Zeilen bleiben gezählt. */
const ausgeblendet = (t: string) => t.replace(/^([^%\n]*)(\\begin\s*\{(comment|verbatim|lstlisting)\}[^]*?\\end\s*\{\3\}|\\iffalse\b[^]*?\\fi\b)/gm, (_, davor: string, weg: string) => davor + weg.replace(/[^\n]/g, ' '))

/** Gliederung ab einer Datei, dazu alle Dateien, die sie einbindet. Die Tiefe zählt ab der obersten Ebene, die vorkommt. */
export function gliederung(start: string, texte: Projekttext[]): { punkte: Punkt[]; dateien: Set<string> } {
  const nachPfad = new Map(texte.map((t) => [t.pfad.toLowerCase(), t]))
  const liste: Ereignis[] = [], dateien = new Set<string>()
  // Eigene Befehle für Überschriften, etwa \mychapter.
  const eigene = new Map<string, Kopfbefehl>(ueberschriftbefehle(texte.filter((t) => /\.(tex|ltx|sty|cls)$/i.test(t.pfad)).map((t) => t.text).join('\n')).filter((b) => !EBENEN.includes(b.name)).map((b) => [b.name, b]))
  const stelle = new RegExp(eigene.size ? `\\\\(?<eigen>${[...eigene.keys()].join('|')})(?![a-zA-Z@])\\*?|${STELLE}` : STELLE, 'g')
  const lesen = (t: Projekttext, weg: string[]) => {
    dateien.add(t.pfad)
    ohneBefehlsinhalt(ausgeblendet(t.text)).split('\n').forEach((roh, i) => {
      const zeile = roh.replace(/(^|[^\\])%.*/, '$1')
      for (const m of zeile.matchAll(stelle)) {
        const g = { ...m.groups } as Ereignis['gruppen'], b = g.eigen && eigene.get(g.eigen)
        if (b) {
          let ab = m.index + m[0].length, a: ReturnType<typeof argument> = null
          for (let o = option(zeile, ab); o; o = option(zeile, ab)) ab = o.bis
          for (let n = 0; n < b.titel; n++) { a = argument(zeile, ab); if (!a) break; ab = a.bis }
          if (!a) continue
          const ebene = OHNE_NUMMER[b.ebene] ?? b.ebene
          liste.push({ gruppen: { ebene, stern: b.nummer ? '' : '*' }, punkt: { titel: titelAb(zeile, a.von), tiefe: EBENEN.indexOf(ebene), zeile: i + 1, pfad: t.pfad } })
          continue
        }
        if (g.ebene) {
          const titel = titelAb(zeile, m.index + m[0].length)
          // Nur die Festlegung eines eigenen Befehls, keine Überschrift.
          if (/#\d/.test(titel)) continue
          if (OHNE_NUMMER[g.ebene]) { g.ebene = OHNE_NUMMER[g.ebene]; g.stern = '*' }
          liste.push({ gruppen: g, punkt: { titel, tiefe: EBENEN.indexOf(g.ebene), zeile: i + 1, pfad: t.pfad } })
          continue
        }
        const ziel = (g.datei ?? (g.darin && `${g.ordner}/${g.darin}`))?.trim()
        if (!ziel) { liste.push({ gruppen: g }); continue }
        const naechste = kandidaten({ pfad: ziel, von: 0, bis: 0, art: 'tex' }, start, t.pfad, []).map((p) => nachPfad.get(p.toLowerCase())).find(Boolean)
        // Eine Datei, die sich selbst einbindet, liefe sonst im Kreis.
        if (naechste && !weg.includes(naechste.pfad) && liste.length < 5000) lesen(naechste, [...weg, naechste.pfad])
      }
    })
  }
  const erste = nachPfad.get(start.toLowerCase())
  if (erste) lesen(erste, [erste.pfad])
  const punkte = nummerieren(liste), oben = Math.min(...punkte.map((p) => p.tiefe))
  return { punkte: punkte.map((p) => ({ ...p, tiefe: p.tiefe - oben })), dateien }
}
