// Bringt LaTeX in Form: Einzüge, Leerzeilen, Zeilenumbrüche und bündige Tabellen. Reine Funktionen.
// Geändert werden nur Leerzeichen und Umbrüche, und nur dort, wo sie im PDF nichts ausmachen.

export type Problem = { zeile: number; text: string }
export type Ergebnis = { text: string } | { problem: Problem }

const WOERTLICH = 'verbatim verbatim* Verbatim Verbatim* BVerbatim LVerbatim SaveVerbatim lstlisting minted alltt comment filecontents filecontents* luacode luacode* pycode pythontex tcblisting listing'.split(' ')
/** Hier trennt `&` Spalten. In Mathe bleibt `&=` zusammen. */
const TABELLEN = 'tabular tabular* tabularx tabulary longtable tabu array matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix smallmatrix cases dcases'.split(' ')
const AUSGERICHTET = 'align align* aligned alignat alignat* alignedat flalign flalign* split eqnarray eqnarray*'.split(' ')
const LISTEN = ['itemize', 'enumerate', 'description']
/** Diese beginnen auf einer eigenen Zeile. Kleine wie `pmatrix` dürfen mitten in der Formel stehen. */
const BLOECKE = new Set(['document', 'figure', 'figure*', 'table', 'table*', 'center', 'quote', 'quotation', 'abstract', 'equation', 'equation*', 'gather', 'gather*', 'multline', 'multline*', 'align', 'align*', 'flalign', 'flalign*', 'alignat', 'alignat*', 'theorem', 'lemma', 'proof', 'definition', 'corollary', 'remark', 'example', 'frame', 'itemize', 'enumerate', 'description'])
/** Zeichnungen und ihre Einstellungen: Dort ordnen viele ihre Spalten von Hand. */
const ZEICHNUNGEN = new Set(['tikzpicture', 'axis', 'semilogyaxis', 'semilogxaxis', 'loglogaxis', 'groupplot', 'pgfpicture', 'circuitikz', 'forest', 'tikzcd', 'pspicture'])
/** In solchen Zeilen können Leerzeichen und Klammern wörtlich gemeint sein. */
const HEIKEL = /\\(verb|Verb|lstinline|mintinline|mint|url|path|nolinkurl|href|catcode)(?![a-zA-Z])/
const UEBERSCHRIFT = /^\\(part|chapter|section|subsection|subsubsection)\*?\s*[[{]/
const FORMELN = new Set([...AUSGERICHTET, 'equation', 'equation*', 'gather', 'gather*', 'gathered', 'multline', 'multline*'])
const MAX_SPALTE = 60
/** Beginnt ein Argument weiter rechts, rückt die nächste Zeile nur um Stufen ein. */
const MAX_ARGUMENT = 40

const stelle = (text: string, i: number) => {
  // Eine ungerade Zahl von `\` davor heißt: Das Zeichen gehört zum Befehl.
  let n = 0
  while (text[i - 1 - n] === '\\') n++
  return n % 2 === 1
}

/** Trennt den Kommentar ab. `%` am Ende einer Zeile zählt dazu, weil davor kein Leerzeichen entstehen darf. */
export function teilen(zeile: string): [string, string] {
  for (let i = 0; i < zeile.length; i++) if (zeile[i] === '%' && !stelle(zeile, i)) return [zeile.slice(0, i), zeile.slice(i)]
  return [zeile, '']
}

/** `\verb|…|` und Ähnliches durch Platzhalter gleicher Länge ersetzen, damit Klammern und `%` darin nicht zählen. */
const ohneWoertliches = (zeile: string) =>
  zeile
    .replace(/\\(?:verb|Verb|lstinline)\*?(?:\[[^\]]*\])?([^\sa-zA-Z*{[])(.*?)\1/g, (t) => 'x'.repeat(t.length))
    .replace(/\\(?:url|path|nolinkurl|href|lstinline)\s*\{([^{}]*)\}/g, (t) => t.replace(/%/g, 'x'))

type Offen = { art: '{' | '[' | '\\[' | '$$' | 'umgebung'; name: string; zeile: number; punkt: boolean; /** Ob die Zeile, die es öffnet, selbst eine Fortsetzung ist. */ zusatz: number; /** Einzug der ersten Zeile darin, wie er in der Datei steht. */ basis?: number; /** Dahinter steht schon ein Argument: Die nächsten kommen genau darunter. */ unter?: { zeile: Zeile; spalte: number } }
type Marke = { typ: '{' | '}' | '[' | ']' | '\\[' | '\\]' | '$$' | 'begin' | 'end'; name: string; ort: number; ende: number }

function marken(code: string): Marke[] {
  const liste: Marke[] = []
  for (const m of code.matchAll(/\\(begin|end)\s*\{([^{}]*)\}|\\[[\]]|\\[^]|\$\$|[{}[\]]/g)) {
    const t = m[0]
    if (m[1]) liste.push({ typ: m[1] as 'begin' | 'end', name: m[2], ort: m.index, ende: m.index + t.length })
    else if (t === '{' || t === '}' || t === '[' || t === ']' || t === '\\[' || t === '\\]' || t === '$$') liste.push({ typ: t, name: '', ort: m.index, ende: m.index + t.length })
  }
  return liste
}

/** Trennt an `&` oder `\\`, aber nicht innerhalb von Klammern und Umgebungen. */
function trennen(code: string, an: '&' | '\\\\'): string[] {
  const teile: string[] = []
  let tiefe = 0, von = 0
  for (const m of code.matchAll(/\\(begin|end)\s*\{[^{}]*\}|\\[^]|[{}&]/g)) {
    if (m[1] === 'begin' || m[0] === '{') tiefe++
    else if (m[1] === 'end' || m[0] === '}') tiefe--
    else if (!tiefe && m[0] === an) { teile.push(code.slice(von, m.index)); von = m.index + m[0].length }
  }
  return [...teile, code.slice(von)]
}

/** Leerraum am Ende weg, aber `\ ` behält sein Leerzeichen. */
const hinten = (t: string) => { const k = t.trimEnd(); return k.length < t.length && k.endsWith('\\') && !stelle(k, k.length - 1) ? k + ' ' : k }

type Zeile = { text: string; /** Wörtlich übernehmen. */ fest: boolean; einzug: number; /** Statt am Rand beginnt der Einzug unter dieser Stelle. */ unter?: Offen['unter']; /** Nummer der Tabelle, zu der die Zeile gehört. */ tabelle: number; nr: number }

/** Setzt Umgebungen, `\item` und Tabellenzeilen auf eigene Zeilen, wo schon ein Leerzeichen steht. */
function umbrechen(code: string, inTabelle: boolean): string[] {
  if (HEIKEL.test(code)) return [code]
  const orte = new Set<number>()
  let tiefe = 0
  for (const m of code.matchAll(/\\(begin|end)\s*\{([^{}]*)\}|\\item(?![a-zA-Z])|\\\\(?:\*|\[[^\]]*\])*|\\[^]|[{}]/g)) {
    const t = m[0], ende = m.index + t.length
    if (t === '{') tiefe++
    else if (t === '}') tiefe--
    if (tiefe) continue
    const davor = /\s/.test(code[m.index - 1] ?? ''), danach = /\s/.test(code[ende] ?? '')
    if (m[1] && BLOECKE.has(m[2])) {
      if (davor) orte.add(m.index)
      if (m[1] === 'end' && danach) orte.add(ende)
    } else if (t === '\\item' && davor) orte.add(m.index)
    else if (inTabelle && t.startsWith('\\\\') && danach && !/^\s*\\(hline|cline|toprule|midrule|bottomrule|cmidrule|end|noalign|addlinespace|endhead|endfirsthead|endfoot|endlastfoot)(?![a-zA-Z])/.test(code.slice(ende))) orte.add(ende)
  }
  const teile: string[] = []
  let von = 0
  for (const o of [...orte].sort((a, b) => a - b)) { teile.push(code.slice(von, o)); von = o }
  return [...teile, code.slice(von)].filter((t, _, alle) => t.trim() || alle.length === 1)
}

function tabelleOrdnen(zeilen: Zeile[], mathe: boolean) {
  type Reihe = { z: Zeile; zellen: string[]; rest: string; kommentar: string }
  const reihen: Reihe[] = []
  for (const z of zeilen) {
    const [code, kommentar] = teilen(z.text)
    if (trennen(code, '&').length < 2) continue
    const stuecke = trennen(code, '\\\\')
    // Mehrere Reihen in einer Zeile, eine Reihe über mehrere Zeilen, Wörtliches: Finger weg von der ganzen Tabelle.
    const letzte = z === zeilen.findLast((x) => teilen(x.text)[0].trim())
    if (HEIKEL.test(code) || stuecke.length > 2 || (stuecke.length < 2 && (!letzte || kommentar))) return
    if (marken(code).reduce((n, m) => n + (m.typ === '{' || m.typ === 'begin' ? 1 : m.typ === '}' || m.typ === 'end' ? -1 : 0), 0)) return
    reihen.push({ z, zellen: trennen(stuecke[0], '&'), rest: stuecke.length > 1 ? '\\\\' + stuecke[1].trimEnd() : '', kommentar })
  }
  const verbunden = (zelle: string) => Number(/^\s*\\multicolumn\s*\{\s*(\d+)\s*\}/.exec(zelle)?.[1] ?? 0)
  const breite: number[] = []
  const sauber = (zelle: string, i: number) => (mathe && i && !/^\s/.test(zelle) ? '' : i ? ' ' : '') + hinten(zelle.trimStart())
  for (const r of reihen) {
    let spalte = 0
    r.zellen.forEach((zelle, i) => {
      const n = verbunden(zelle)
      // Die letzte Reihe braucht kein `\\`. Dann soll sie die anderen auch nicht nach rechts schieben.
      if (!n && (r.rest || i < r.zellen.length - 1)) breite[spalte] = Math.max(breite[spalte] ?? 0, [...sauber(zelle, i)].length)
      spalte += n || 1
    })
  }
  const buendig = reihen.length > 1 && breite.every((b) => !(b > MAX_SPALTE))
  for (const r of reihen) {
    let spalte = 0
    const teile = r.zellen.map((zelle, i) => {
      const t = sauber(zelle, i), n = verbunden(zelle), letzte = i === r.zellen.length - 1
      const soll = n ? 0 : (breite[spalte] ?? 0)
      spalte += n || 1
      return buendig && !(letzte && !r.rest) ? t + ' '.repeat(Math.max(0, soll - [...t].length)) : t
    })
    r.z.text = hinten(teile.join(' &') + (r.rest ? ' ' + r.rest : '')) + (r.kommentar && ' ' + r.kommentar)
  }
}

function einheit(text: string) {
  const zeilen = text.split('\n')
  // Ohne Einzüge zählt, was Texwell auch beim Schreiben einfügt.
  if (zeilen.filter((z) => /^\t/.test(z)).length >= zeilen.filter((z) => /^ {2,}\S/.test(z)).length) return '\t'
  return zeilen.some((z) => /^ {2}\S/.test(z)) ? '  ' : '    '
}

/** `bib`: Literaturdatei, dort ist `%` kein Kommentar und nur der Einzug ändert sich. */
export function ordnen(text: string, { bib = false } = {}): Ergebnis {
  if (/^[^%\n]*\\(obeylines|obeyspaces)(?![a-zA-Z])/m.test(text)) return { problem: { zeile: 0, text: 'In dieser Datei zählen Umbrüche und Leerzeichen (\\obeylines). Texwell formatiert sie deshalb nicht.' } }
  const woertlich = new Set(WOERTLICH)
  for (const m of text.matchAll(/\\(?:lstnewenvironment|DefineVerbatimEnvironment|newtcblisting|newtcbinputlisting)\s*(?:\[[^\]]*\])?\s*\{([^{}]+)\}/g)) woertlich.add(m[1])
  for (const m of text.matchAll(/\\newminted\s*(?:\[([^\]]+)\])?\s*\{([^{}]+)\}/g)) woertlich.add(m[1] ?? `${m[2]}code`)
  const ganz = /\\documentclass/.test(text), sprung = einheit(text)
  // Im Vorspann und in Paketen nur Einzüge: Dort stehen Definitionen, in denen Leerzeichen zählen können.
  let imText = !bib && !ganz && !/\\(NeedsTeXFormat|ProvidesPackage|ProvidesClass)/.test(text)
  const offen: Offen[] = [], aus: Zeile[] = []
  const tabellen = new Map<number, { mathe: boolean; zeilen: Zeile[] }>()
  let tabelleNr = 0, imWoertlichen = '', problem: Problem | null = null
  const tabelle: { nr: number; tiefe: number; name: string }[] = []
  const meldung = (zeile: number, t: string) => { problem ??= { zeile, text: t } }

  text.split('\n').forEach((roh, i) => {
    const nr = i + 1, spalte = /^\s*/.exec(roh)![0].replace(/\t/g, '    ').length
    if (problem) return
    if (imWoertlichen) {
      aus.push({ text: roh, fest: true, einzug: 0, tabelle: 0, nr })
      if (roh.includes(`\\end{${imWoertlichen}}`)) { imWoertlichen = ''; offen.pop() }
      return
    }
    const maske = bib ? roh : ohneWoertliches(roh)
    const laenge = bib ? maske.length : teilen(maske)[0].length
    const code = roh.slice(0, laenge), kommentar = roh.slice(laenge)
    const inTabelle = () => { const t = tabelle.at(-1); return t && offen.length === t.tiefe ? t : undefined }
    // Der Kommentar bleibt am letzten Stück.
    const stuecke = imText && !bib ? umbrechen(code, !!inTabelle()) : [code]
    stuecke.forEach((stueck, k) => {
      const letztes = k === stuecke.length - 1
      let s = letztes ? (kommentar ? stueck + kommentar.trimEnd() : hinten(stueck)) : hinten(stueck)
      s = s.trimStart()
      const sichtbar = bib ? s : teilen(ohneWoertliches(s))[0]
      const zutun = marken(sichtbar)
      const war = offen.length, vorher = [...offen]
      let tiefst = war
      const reihe = inTabelle()
      const beginnt = zutun.length ? sichtbar.slice(0, zutun[0].ort).trim() === '' : false
      const hoch = (o: Pick<Offen, 'art' | 'name'>) => offen.push({ ...o, zeile: nr, punkt: false, zusatz: haengt })
      const runter = () => { if (vorn) haengt = offen.at(-1)!.zusatz; offen.pop(); tiefst = Math.min(tiefst, offen.length) }
      // Schließt die Zeile gleich am Anfang etwas, rückt sie selbst schon heraus.
      let vorn = beginnt, einzug = war, bis = 0
      // In Formeln und Zeichnungen rücken viele ein, was zur Zeile davor gehört. Das bleibt als eine Stufe erhalten.
      const um = offen.at(-1), gezeichnet = offen.some((o) => ZEICHNUNGEN.has(o.name))
      let haengt = !bib && k === 0 && um?.basis !== undefined && spalte > um.basis && !um.unter && (gezeichnet || FORMELN.has(um.name) || um.art === '\\[' || um.art === '$$') && !trennen(sichtbar, '&')[1] ? 1 : 0
      const schliesst = /^(\]|\}|\\end\s*\{|\\\])/.test(sichtbar)
      if (um && k === 0 && um.basis === undefined && sichtbar.trim() && !schliesst) um.basis = spalte
      const neu: { o: Offen; ende: number }[] = []
      for (const [mi, m] of zutun.entries()) {
        if (vorn && sichtbar.slice(bis, m.ort).trim() !== '' && bis) vorn = false
        bis = m.ende
        if (problem) return
        const oben = offen.at(-1)
        const zahl = offen.length
        if (m.typ === '{') hoch({ art: '{', name: '' })
        else if (m.typ === '[') {
          // Einstellungen über mehrere Zeilen. Ein `[` mitten im Text oder in `\\\\[2pt]` zählt nicht.
          const nachBegin = zutun.some((b) => b.typ === 'begin' && b.ende === m.ort && ZEICHNUNGEN.has(b.name))
          // An einem Befehl der Zeichnung, aber nur, wenn es in dieser Zeile offen bleibt.
          const amBefehl = gezeichnet && /\\(?!(?:left|right|[bB]igg?)[lr]?$)[a-zA-Z]+\*?$/.test(sichtbar.slice(0, m.ort)) && zutun.slice(mi + 1).reduce((n, x) => (n < 1 ? n : n + (x.typ === '[' ? 1 : x.typ === ']' ? -1 : 0)), 1) > 0
          if (oben?.art === '[' || nachBegin || amBefehl || (sichtbar.slice(m.ende).trim() === '' && sichtbar[m.ort - 1] !== '\\')) hoch({ art: '[', name: '' })
        } else if (m.typ === ']') { if (oben?.art === '[') runter() }
        else if (m.typ === '}') {
          // In Definitionen steht `\begin` oft in einer Klammer und `\end` in der nächsten.
          let w = offen.length
          while (w && offen[w - 1].art !== '{') w--
          if (!w) return meldung(nr, 'Hier schließt eine Klammer „}“, zu der keine öffnende gehört.')
          while (offen.length >= w) runter()
        } else if (m.typ === '\\[') hoch({ art: '\\[', name: '' })
        else if (m.typ === '\\]') { if (oben?.art === '\\[') runter() }
        else if (m.typ === '$$') { if (oben?.art === '$$') runter(); else hoch({ art: '$$', name: '' }) }
        else if (m.typ === 'begin') {
          if (m.name === 'document') { imText = true; continue }
          hoch({ art: 'umgebung', name: m.name })
          if (woertlich.has(m.name)) {
            if (!sichtbar.slice(m.ende).includes(`\\end{${m.name}}`)) imWoertlichen = m.name
            else { offen.pop() }
            break
          }
          const mathe = AUSGERICHTET.includes(m.name)
          if (imText && (mathe || TABELLEN.includes(m.name))) {
            tabelle.push({ nr: ++tabelleNr, tiefe: offen.length, name: m.name })
            tabellen.set(tabelleNr, { mathe, zeilen: [] })
          }
        } else {
          if (m.name === 'document') continue
          while (offen.at(-1)?.art === '[') runter()
          const oben = offen.at(-1), drin = offen.some((o) => o.art === '{')
          if (oben?.art === 'umgebung' && oben.name === m.name) {
            if (tabelle.at(-1)?.tiefe === offen.length) tabelle.pop()
            runter()
          } else if (!drin) return meldung(oben?.art === 'umgebung' ? oben.zeile : nr, oben?.art === 'umgebung' ? `„\\begin{${oben.name}}“ wird nicht geschlossen. In Zeile ${nr} steht stattdessen „\\end{${m.name}}“.` : `Zu „\\end{${m.name}}“ fehlt das „\\begin{${m.name}}“.`)
        }
        if (offen.length > zahl && /^[{[]$/.test(m.typ)) neu.push({ o: offen.at(-1)!, ende: m.ende })
        if (vorn) einzug = Math.min(einzug, offen.length)
      }
      // Was in einem Listenpunkt steht, rückt eins weiter ein als sein `\item`.
      const stufen = offen.slice(0, einzug).filter((o, j) => o.punkt && !(j === einzug - 1 && /^\\item(?![a-zA-Z])/.test(sichtbar))).length
      const liste = offen[einzug - 1]
      if (/^\\item(?![a-zA-Z])/.test(sichtbar) && liste?.art === 'umgebung' && LISTEN.includes(liste.name)) liste.punkt = true
      const zusatz = offen.slice(0, einzug).reduce((n, o) => n + o.zusatz, 0) + haengt
      // Steht die Zeile in einem Argument, zählen Stufen erst ab dessen Klammer.
      const j = vorher.slice(0, einzug).findLastIndex((o) => o.unter)
      const drin = vorher.slice(j + 1, einzug)
      const inArgument = j < 0 ? 0 : drin.length + drin.filter((o, n) => o.punkt && !(n === drin.length - 1 && /^\\item(?![a-zA-Z])/.test(sichtbar))).length + drin.reduce((n, o) => n + o.zusatz, 0) + haengt
      if (imText && !gezeichnet && !offen.some((o) => ZEICHNUNGEN.has(o.name)) && !HEIKEL.test(s) && (!reihe || reihe.tiefe > tiefst)) {
        const [c, rest] = teilen(s)
        s = c.replace(/([^\s\\]) {2,}(?=\S)/g, '$1 ') + rest
      }
      const z: Zeile = { text: s, fest: false, einzug: !s ? 0 : j < 0 ? einzug + stufen + zusatz : inArgument, unter: s && j >= 0 ? vorher[j].unter : undefined, tabelle: 0, nr }
      for (const { o, ende } of neu) {
        // Nur am Befehl oder an einer Einstellung, und nur, wenn dahinter schon etwas steht.
        const davor = sichtbar.slice(0, ende - 1), danach = sichtbar.slice(ende).trim()
        if (bib || reihe || !offen.includes(o) || !danach || /^\\begin(?![a-zA-Z])/.test(danach) || !/(\\[a-zA-Z@]+\*?|[\]}=])$/.test(davor) || !sichtbar.startsWith('\\') && !offen.some((x) => x.art === '[')) continue
        const spalte = [...s.slice(0, ende)].length
        if (s.slice(0, ende) === sichtbar.slice(0, ende) && spalte <= MAX_ARGUMENT) o.unter = { zeile: z, spalte }
      }
      if (reihe && tiefst >= reihe.tiefe && s && !/^%/.test(s)) tabellen.get(reihe.nr)!.zeilen.push(z)
      aus.push(z)
    })
  })
  if (!problem && offen.length) {
    const o = offen.find((x) => x.art === '{') ?? offen[0]
    meldung(o.zeile, o.art === 'umgebung' ? `„\\begin{${o.name}}“ wird nicht geschlossen.` : `Hier öffnet sich „${o.art}“ und wird nicht geschlossen.`)
  }
  if (problem) return { problem }
  for (const t of tabellen.values()) tabelleOrdnen(t.zeilen, t.mathe)

  const rand = (z: Zeile): string => (z.unter ? rand(z.unter.zeile) + ' '.repeat(z.unter.spalte) : '') + sprung.repeat(z.einzug)
  const fertig: string[] = []
  let anfang = !ganz && imText
  aus.forEach((z, i) => {
    if (z.fest) return fertig.push(z.text)
    if (!z.text) {
      // Höchstens eine Leerzeile, am Anfang keine.
      if (fertig.length && fertig.at(-1) !== '' ) fertig.push('')
      return
    }
    const davor = fertig.at(-1)
    if (anfang && !z.einzug && !z.unter && UEBERSCHRIFT.test(z.text) && davor && !/^\s*(%|\\(begin|part|chapter|section|subsection|subsubsection|label|clearpage|cleardoublepage|newpage|appendix)(?![a-zA-Z]))/.test(davor) && !/%/.test(davor) && !aus[i - 1]?.fest) fertig.push('')
    fertig.push(rand(z) + z.text)
    if (/^\\begin\s*\{document\}/.test(z.text)) anfang = true
  })
  while (fertig.length && !fertig.at(-1)) fertig.pop()
  return { text: fertig.length ? fertig.join('\n') + '\n' : '' }
}

/** Kleinste Änderungen dazwischen, damit Cursor und Markierung bleiben. `null`, wenn mehr als Leerraum anders wäre. */
export function leerraumAenderungen(alt: string, neu: string): { from: number; to: number; insert: string }[] | null {
  const liste: { from: number; to: number; insert: string }[] = []
  const leer = (t: string, i: number) => { while (i < t.length && /\s/.test(t[i])) i++; return i }
  let a = 0, n = 0
  while (a < alt.length || n < neu.length) {
    const a2 = leer(alt, a), n2 = leer(neu, n)
    const insert = neu.slice(n, n2)
    if (alt.slice(a, a2) !== insert) liste.push({ from: a, to: a2, insert })
    if (alt[a2] !== neu[n2]) return null
    a = a2 + 1
    n = n2 + 1
  }
  return liste
}
