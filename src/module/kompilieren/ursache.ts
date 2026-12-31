// Findet zu einer Meldung die Stelle, an der es wirklich hakt. TeX nennt nur die Zeile, in der es
// den Fehler bemerkt: das \end einer Tabelle, \printbibliography, das Ende des Absatzes.
// Reine Funktionen, ohne Oberfläche.
import type { Projekttext } from '../../gemeinsam/rust'

export type Ort = { pfad: string; zeile: number; von: number; bis: number }
/** Was TeX zum Fehler zeigt: von innen nach außen, was schon gelesen war und was noch kam. */
export type Ausschnitt = { davor: string; danach: string; direkt: boolean }
type Zeichen = { t: string; pos: number }

const ZEICHEN = /\\[A-Za-z@]+|\\[^]|%.*|[&$_^#{}]/g
/** Befehle und Sonderzeichen, ohne Kommentare. `\&` ist ein Befehl, kein `&`. */
function zeichen(text: string): Zeichen[] {
  return [...text.matchAll(ZEICHEN)].filter((m) => m[0][0] !== '%').map((m) => ({ t: m[0], pos: m.index }))
}

function ortBei(t: Projekttext, pos: number, laenge: number): Ort {
  const anfang = t.text.lastIndexOf('\n', pos - 1) + 1
  return { pfad: t.pfad, zeile: t.text.slice(0, pos).split('\n').length, von: pos - anfang, bis: pos - anfang + laenge }
}
/** Anfang und Ende einer Zeile, gezählt ab 1. */
function zeileIn(text: string, nr: number): [number, number] {
  let von = 0
  for (let i = 1; i < nr; i++) {
    const n = text.indexOf('\n', von)
    if (n < 0) return [text.length, text.length]
    von = n + 1
  }
  const bis = text.indexOf('\n', von)
  return [von, bis < 0 ? text.length : bis]
}

/** Liest die Zeilen unter einer Fehlermeldung, bis „l.12 …“. */
export function ausschnitte(zeilen: string[]): Ausschnitt[] {
  const liste: Ausschnitt[] = []
  for (let i = 0; i < zeilen.length; i++) {
    const direkt = /^l\.\d+ ?/.exec(zeilen[i])
    const innen = /^(?:<[^>]*>|\\\S.*?->|\\\S+ (?=\.\.\.))\s?/.exec(zeilen[i])
    if (!direkt && !innen) continue
    // Die zweite Hälfte steht eingerückt darunter, genau da, wo die erste aufhört.
    const danach = /^\s*$/.test((zeilen[i + 1] ?? '').slice(0, Math.max(0, zeilen[i].length - 1))) ? (zeilen[i + 1] ?? '').trim() : ''
    liste.push({ davor: zeilen[i].slice((direkt ?? innen)![0].length), danach, direkt: !!direkt })
    if (direkt) break
  }
  return liste
}

/** Zum Vergleichen: ohne Leerraum, Klammern und das, was Biber in Namen einsetzt. */
const glatt = (t: string) => t.replace(/\\bib(?:name|init)delim[a-z]?|\\bib\w+dash/g, '').replace(/[\s{}~]|\.\.\./g, '')
function gleichVorn(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}
function gleichHinten(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}

/** Das Vorkommen von `token`, dessen Umgebung am besten zum Ausschnitt passt. */
function besteStelle(t: Projekttext, von: number, bis: number, token: string, a: Ausschnitt): { ort: Ort; wert: number } | null {
  const vorn = glatt(a.davor.trimEnd().slice(0, -token.length)), hinten = glatt(a.danach)
  let beste: { pos: number; wert: number } | null = null
  for (const z of zeichen(t.text.slice(von, bis))) {
    if (z.t !== token) continue
    const pos = von + z.pos
    const wert = gleichHinten(glatt(t.text.slice(Math.max(0, pos - 300), pos)), vorn) + gleichVorn(glatt(t.text.slice(pos + token.length, pos + token.length + 300)), hinten)
    if (!beste || wert > beste.wert) beste = { pos, wert }
  }
  return beste && { ort: ortBei(t, beste.pos, token.length), wert: beste.wert }
}

/** Der Bereich, den TeX in einem Stück gelesen haben kann: die Umgebung, die hier endet, oder der Absatz. */
function bereich(text: string, zeile: number): [number, number] {
  const [von, bis] = zeileIn(text, zeile)
  const ende = /\\end\s*\{([^}]+)\}/.exec(text.slice(von, bis))
  if (ende && ende[1] !== 'document') {
    let tiefe = 0
    const marken = [...text.slice(0, von + ende.index).matchAll(/\\(begin|end)\s*\{([^}]+)\}/g)].filter((m) => m[2] === ende[1])
    for (const m of marken.reverse()) {
      if (m[1] === 'end') tiefe++
      else if (tiefe-- === 0) return [m.index, bis]
    }
  }
  // Am Ende eines Absatzes meldet sich TeX erst in der leeren Zeile danach.
  const davor = text.slice(0, von).trimEnd().length
  const absatz = text.slice(0, text.slice(von, bis).trim() ? von : davor)
  const leer = [...absatz.matchAll(/\n[ \t]*\n/g)].at(-1)
  return [leer ? leer.index + leer[0].length : 0, bis]
}

/** Rechenzeichen außerhalb einer Formel, sonst das $, das offen bleibt. */
function mathestelle(text: string, von: number, bis: number): Zeichen | null {
  let offen: Zeichen | null = null, umgebung = 0
  const teil = text.slice(von, bis), alle = zeichen(teil)
  for (let i = 0; i < alle.length; i++) {
    const z = alle[i]
    if (z.t === '$') {
      if (alle[i + 1]?.t === '$' && alle[i + 1].pos === z.pos + 1) i++
      offen = offen ? null : z
    } else if (z.t === '\\(' || z.t === '\\[') offen = z
    else if (z.t === '\\)' || z.t === '\\]') offen = null
    else if (z.t === '\\begin' || z.t === '\\end') {
      if (/^\s*\{(equation|align|gather|multline|eqnarray|math|displaymath|flalign|alignat|tikzpicture)/.test(teil.slice(z.pos + z.t.length))) umgebung += z.t === '\\begin' ? 1 : -1
    } else if (/^\\(label|ref|eqref|[cC]?ref|autoref|pageref|\w*cite\w*|input|include|includegraphics|url|href|file|path|bibliography)$/.test(z.t)) {
      // In Namen darf ein _ stehen.
      const arg = /^\*?(?:\s*\[[^\]]*\])*\s*\{[^}]*\}/.exec(teil.slice(z.pos + z.t.length))
      while (arg && alle[i + 1] && alle[i + 1].pos < z.pos + z.t.length + arg[0].length) i++
    } else if ((z.t === '_' || z.t === '^') && !offen && umgebung <= 0) return { t: z.t, pos: von + z.pos }
  }
  return offen && { t: offen.t, pos: von + offen.pos }
}

/** Die Klammer, die offen bleibt. */
function offeneKlammer(text: string, von: number, bis: number): number | null {
  const stapel: number[] = []
  for (const z of zeichen(text.slice(von, bis))) {
    if (z.t === '{') stapel.push(von + z.pos)
    else if (z.t === '}') stapel.pop()
  }
  return stapel.at(-1) ?? null
}

/** Wie viele Spalten `{l|p{2cm}*{3}{c}}` ergibt. */
function spalten(angabe: string): number {
  let t = angabe
  const ohne = /[@!><pmbwWDS]\s*(?:\{(?:[^{}]|\{[^{}]*\})*\}|\[[^\]]*\])*/g
  for (let m; (m = /\*\s*\{(\d+)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(t));) t = t.slice(0, m.index) + m[2].repeat(Math.min(50, Number(m[1]))) + t.slice(m.index + m[0].length)
  return t.replace(ohne, (m) => (/^[@!><]/.test(m) ? '' : 'c')).replace(/[^A-Za-z]/g, '').length
}
/** Das erste &, für das die Tabelle keine Spalte mehr hat. */
function zuVieleSpalten(t: Projekttext, von: number, bis: number): Ort | null {
  const teil = t.text.slice(von, bis)
  const kopf = /\\begin\s*\{(tabularx|tabulary|tabular\*)\}\s*\{[^{}]*\}\s*(?:\[[^\]]*\]\s*)?\{|\\begin\s*\{(tabular|longtable|array)\}\s*(?:\[[^\]]*\]\s*)?\{/.exec(teil)
  if (!kopf) return null
  let i = kopf.index + kopf[0].length, tiefe = 1
  const ab = i
  while (i < teil.length && tiefe) { if (teil[i] === '{') tiefe++; else if (teil[i] === '}') tiefe--; i++ }
  const erlaubt = spalten(teil.slice(ab, i - 1))
  let n = 1, klammer = 0
  for (const z of zeichen(teil.slice(i))) {
    if (z.t === '{') klammer++
    else if (z.t === '}') klammer--
    else if (klammer) continue
    else if (z.t === '\\\\' || z.t === '\\tabularnewline') n = 1
    else if (z.t === '\\multicolumn') n += Number(/^\s*\{(\d+)\}/.exec(teil.slice(i + z.pos + z.t.length))?.[1] ?? 1) - 1
    else if (z.t === '&' && ++n > erlaubt) return ortBei(t, von + i + z.pos, 1)
  }
  return null
}

type Feld = { schluessel: string; name: string; von: number; bis: number }
/** Felder einer Literaturdatei samt ihrer Lage im Text. */
function felder(text: string): Feld[] {
  const liste: Feld[] = []
  const koepfe = [...text.matchAll(/@(\w+)\s*[{(]\s*([^,\s}=]+)\s*,/g)].filter((m) => !/^(string|comment|preamble)$/i.test(m[1]))
  for (const [k, m] of koepfe.entries()) {
    const ende = koepfe[k + 1]?.index ?? text.length
    let i = m.index + m[0].length
    for (;;) {
      const kopf = /^[\s,]*([\w-]+)\s*=\s*/.exec(text.slice(i, ende))
      if (!kopf) break
      const von = (i += kopf[0].length)
      let tiefe = 0, zitat = false
      for (; i < ende; i++) {
        const c = text[i]
        if (c === '\\') i++
        else if (c === '{') tiefe++
        else if (c === '}' && --tiefe < 0) break
        else if (c === '"' && !tiefe) zitat = !zitat
        else if (c === ',' && !tiefe && !zitat) break
      }
      liste.push({ schluessel: m[2], name: kopf[1].toLowerCase(), von, bis: Math.min(i, ende) })
    }
  }
  return liste
}

const istTex = (p: string) => /\.(tex|ltx|tikz)$/i.test(p), istBib = (p: string) => /\.bib$/i.test(p)
/** Hier stehen Adressen, oder es kommt nicht ins Dokument. */
const NICHT_GESETZT = /^(url|urlraw|doi|file|eprint|abstract|keywords|annote|annotation|bdsk.*|timestamp|crossref|xdata|ids)$/

/** Felder aller Quellen, die das Dokument zitiert. */
function zitierteFelder(texte: Projekttext[]): { t: Projekttext; f: Feld }[] {
  const zitiert = new Set<string>()
  let alle = false
  for (const t of texte) if (istTex(t.pfad)) {
    if (/\\\w*cites\b/.test(t.text)) alle = true
    for (const m of t.text.matchAll(/\\\w*cite\w*\*?(?:\s*\[[^\]]*\]){0,2}\s*\{([^}]*)\}/gi)) for (const s of m[1].split(',')) zitiert.add(s.trim())
  }
  if (zitiert.has('*')) alle = true
  return texte.filter((t) => istBib(t.pfad)).flatMap((t) => felder(t.text).filter((f) => !NICHT_GESETZT.test(f.name) && (alle || zitiert.has(f.schluessel))).map((f) => ({ t, f })))
}

/** Zeichen in zitierten Quellen, die LaTeX dort nicht verträgt. */
export function literaturstellen(texte: Projekttext[], art: '&' | '%' | '_'): Ort[] {
  return zitierteFelder(texte).flatMap(({ t, f }) => {
    const wert = t.text.slice(f.von, f.bis)
    if (art === '_') {
      const m = mathestelle(t.text, f.von, f.bis)
      return m ? [ortBei(t, m.pos, m.t.length)] : []
    }
    // In Adressen stört beides nicht.
    const rein = wert.replace(/\\(?:url|href|path)\s*\{[^}]*\}/g, (m) => ' '.repeat(m.length))
    return [...rein.matchAll(art === '&' ? /\\[^]|(&)/g : /\\[^]|(%)/g)].filter((m) => m[1]).map((m) => ortBei(t, f.von + m.index, 1))
  })
}

/** Sucht die Ursache eines Fehlers. `null`: Es bleibt bei der Zeile, die TeX nennt. */
export function ursache(meldung: string, pfad: string | undefined, zeile: number | undefined, teile: Ausschnitt[], texte: Projekttext[]): Ort | null {
  const hier = texte.find((t) => t.pfad === pfad)
  const [von, bis] = hier && zeile ? bereich(hier.text, zeile) : [0, 0]
  const innen = teile[0]

  if (/^Undefined control sequence|^Misplaced alignment tab character &/.test(meldung) && innen) {
    const token = meldung[0] === 'M' ? '&' : /\\(?:[A-Za-z@]+|.)\s*$/.exec(innen.davor)?.[0].trim()
    if (!token) return null
    if (innen.direkt && hier && zeile) {
      const [a, b] = zeileIn(hier.text, zeile)
      return besteStelle(hier, a, b, token, innen)?.ort ?? null
    }
    const nah = hier && besteStelle(hier, von, bis, token, innen)
    if (nah && (token !== '&' || nah.wert)) return nah.ort
    // Aus einer Quelle, einer Überschrift im Verzeichnis oder einem eigenen Befehl.
    const fern = [
      ...zitierteFelder(texte).map(({ t, f }) => besteStelle(t, f.von, f.bis, token, innen)),
      ...texte.filter((t) => !istBib(t.pfad)).map((t) => besteStelle(t, 0, t.text.length, token, innen)),
    ].filter((s) => s !== null).sort((a, b) => b.wert - a.wert)[0]
    // Ein & steht in jeder Tabelle, da muss auch das Drumherum passen.
    return fern && (token !== '&' || fern.wert >= (istBib(fern.ort.pfad) ? 1 : 5)) ? fern.ort : null
  }
  if (/^Extra alignment tab/.test(meldung) && hier) {
    if (/\\end\s*\{/.test(hier.text.slice(...zeileIn(hier.text, zeile!)))) return zuVieleSpalten(hier, von, bis)
    return null
  }
  if (/^Missing \$ inserted|^Extra \}, or forgotten \$/.test(meldung)) {
    // Im Literaturverzeichnis nennt TeX die Zeile, die es erzeugt, oder die danach.
    const quelle = literaturstellen(texte, '_')[0]
    if (quelle && (!hier || /\\(printbibliography|bibliography\b|end\s*\{document\})/.test(hier.text.slice(...zeileIn(hier.text, zeile ?? 1))))) return quelle
    if (hier && zeile) {
      const [a, b] = zeileIn(hier.text, zeile), inZeile = hier.text.slice(a, b).trim() ? mathestelle(hier.text, von, b) : null
      const m = inZeile ?? mathestelle(hier.text, von, bis)
      if (m) return ortBei(hier, m.pos, m.t.length)
    }
    return quelle ?? null
  }
  if (/^Paragraph ended before|^Runaway argument/.test(meldung) && hier) {
    const k = offeneKlammer(hier.text, von, bis)
    return k === null ? null : ortBei(hier, k, 1)
  }
  if (/^File ended while scanning/.test(meldung)) {
    for (const t of hier ? [hier] : texte.filter((t) => istTex(t.pfad))) {
      const k = offeneKlammer(t.text, 0, t.text.length)
      if (k !== null) return ortBei(t, k, 1)
    }
  }
  // Fehlt ein \end, meldet es sich erst ganz am Schluss. Hilfreich ist der Anfang.
  const begonnen = /\\begin\{([^}]*)\} on input line (\d+) ended by \\end\{document\}/.exec(meldung)
  if (begonnen && hier) {
    const nr = Number(begonnen[2]), kopf = `\\begin{${begonnen[1]}}`
    for (const t of [hier, ...texte.filter((t) => t !== hier && istTex(t.pfad))]) {
      const [a, b] = zeileIn(t.text, nr), n = t.text.slice(a, b).indexOf(kopf)
      if (n >= 0) return { pfad: t.pfad, zeile: nr, von: n, bis: n + kopf.length }
    }
  }
  return null
}

/** Wo ein Name aus einer Warnung steht: möglichst nah an der genannten Zeile, sonst irgendwo im Projekt. */
export function namensstelle(art: 'ref' | 'cite' | 'label' | 'datei', name: string, pfad: string | undefined, zeile: number | undefined, texte: Projekttext[]): Ort | null {
  const muster = { ref: /\\\w*ref\w*\*?\s*(?:\[[^\]]*\]\s*)*\{([^}]*)\}/gi, cite: /\\\w*cite\w*\*?\s*(?:\[[^\]]*\]\s*)*\{([^}]*)\}/gi, label: /\\label\s*\{([^}]*)\}/g, datei: /\\(?:addbibresource|bibliography)\s*(?:\[[^\]]*\]\s*)?\{([^}]*)\}/g }[art]
  const funde = [...texte].sort((a, b) => Number(b.pfad === pfad) - Number(a.pfad === pfad)).filter((t) => istTex(t.pfad)).flatMap((t) =>
    [...t.text.replace(/(^|[^\\])%.*/gm, (m, v: string) => v + ' '.repeat(m.length - v.length)).matchAll(muster)].flatMap((m) => {
      let ab = m.index + m[0].length - m[1].length - 1
      for (const s of m[1].split(',')) {
        if (s.trim() === name) return [ortBei(t, ab + s.indexOf(name), name.length)]
        ab += s.length + 1
      }
      return []
    }))
  // Doppelt vergeben: Das zweite ist das, was stört.
  if (art === 'label') return funde[1] ?? null
  const gleiche = zeile ? funde.filter((o) => o.pfad === pfad) : []
  return gleiche.sort((a, b) => Math.abs(a.zeile - zeile!) - Math.abs(b.zeile - zeile!))[0] ?? funde[0] ?? null
}
