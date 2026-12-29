// Überschriften eines Dokuments, auch aus eingebundenen Dateien. Reine Funktionen, ohne Oberfläche.
import type { Projekttext } from '../../gemeinsam/rust'
import { kandidaten } from './pfadsuche'

export type Punkt = { titel: string; tiefe: number; zeile: number; pfad: string }

const EBENEN = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph']
const STELLE = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{|\\(?:input|include|subfile)\s*\{([^{}]+)\}|\\(?:sub)?(?:import|inputfrom|includefrom)\*?\s*\{([^{}]*)\}\s*\{([^{}]+)\}/g

function titelAb(zeile: string, anfang: number) {
  let klammern = 1, ende = anfang
  for (; ende < zeile.length && klammern; ende++) {
    if (zeile[ende] === '\\') ende++
    else if (zeile[ende] === '{') klammern++
    else if (zeile[ende] === '}') klammern--
  }
  return zeile.slice(anfang, klammern ? ende : ende - 1).replace(/\\[a-zA-Z]+\s*|[{}]/g, '').replace(/~/g, ' ').trim() || 'Ohne Titel'
}

/** Gliederung ab einer Datei, dazu alle Dateien, die sie einbindet. Die Tiefe zählt ab der obersten Ebene, die vorkommt. */
export function gliederung(start: string, texte: Projekttext[]): { punkte: Punkt[]; dateien: Set<string> } {
  const nachPfad = new Map(texte.map((t) => [t.pfad.toLowerCase(), t]))
  const punkte: Punkt[] = [], dateien = new Set<string>()
  const lesen = (t: Projekttext, weg: string[]) => {
    dateien.add(t.pfad)
    t.text.split('\n').forEach((roh, i) => {
      const zeile = roh.replace(/(^|[^\\])%.*/, '$1')
      for (const m of zeile.matchAll(STELLE)) {
        if (m[1]) {
          punkte.push({ titel: titelAb(zeile, m.index + m[0].length), tiefe: EBENEN.indexOf(m[1]), zeile: i + 1, pfad: t.pfad })
          continue
        }
        const ziel = (m[2] ?? `${m[3]}/${m[4]}`).trim()
        const naechste = kandidaten({ pfad: ziel, von: 0, bis: 0, art: 'tex' }, start, t.pfad, []).map((p) => nachPfad.get(p.toLowerCase())).find(Boolean)
        // Eine Datei, die sich selbst einbindet, liefe sonst im Kreis.
        if (naechste && !weg.includes(naechste.pfad) && punkte.length < 5000) lesen(naechste, [...weg, naechste.pfad])
      }
    })
  }
  const erste = nachPfad.get(start.toLowerCase())
  if (erste) lesen(erste, [erste.pfad])
  const oben = Math.min(...punkte.map((p) => p.tiefe))
  return { punkte: punkte.map((p) => ({ ...p, tiefe: p.tiefe - oben })), dateien }
}
