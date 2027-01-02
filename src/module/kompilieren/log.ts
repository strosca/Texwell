// Macht aus dem Protokoll von TeX eine lesbare Liste auf Deutsch.
import type { Projekttext } from '../../gemeinsam/rust'
import { ausschnitte, literaturstellen, namensstelle, ursache, type Ort } from './ursache'

export type Problem = {
  /** `klein`: LaTeX ist darüber hinweggegangen, das PDF ist trotzdem aktuell. */
  art: 'fehler' | 'klein' | 'warnung' | 'hinweis'
  text: string
  /** Originalmeldung, wenn die deutsche sie nicht wiedergibt. */
  original: string
  /** Ab dem Projektordner. Fehlt, wenn die Stelle nicht zum Projekt gehört. */
  pfad?: string
  zeile?: number
  /** Stelle in der Zeile, wenn sie genau bekannt ist. */
  von?: number
  bis?: number
}

type Regel = [RegExp, string | ((t: RegExpExecArray) => string)]
const FEHLER: Regel[] = [
  [/^Undefined control sequence/, 'Unbekannter Befehl'],
  [/^Missing \$ inserted/, 'Ein $ fehlt: Hier steht Mathe außerhalb einer Formel, oder eine Formel ist nicht geschlossen.'],
  [/^Extra \}, or forgotten \$/, 'Eine } ist zu viel, oder ein $ fehlt.'],
  [/^Missing [{}] inserted/, 'Eine geschweifte Klammer fehlt.'],
  [/^Too many \}'s/, 'Eine } ist zu viel.'],
  [/^Runaway argument|^File ended while scanning use of (\S+)/, (t) => `Eine geschweifte Klammer wurde nicht geschlossen${t[1] ? `, bei ${t[1].replace(/\.$/, '')}` : ''}.`],
  [/^Paragraph ended before (\S+) was complete/, (t) => `Leerzeile innerhalb von ${t[1]}. Vermutlich fehlt eine }.`],
  [/^Misplaced alignment tab character &|^Extra alignment tab/, 'Ein & steht falsch, oder die Zeile hat mehr Spalten als die Tabelle. Ein normales & schreibst du als \\&.'],
  [/^Misplaced \\noalign/, '\\hline oder eine ähnliche Linie steht falsch. Davor fehlt meist ein \\\\.'],
  [/^You can't use `macro parameter character #'/, 'Ein # steht falsch. Als Zeichen schreibst du es \\#.'],
  [/^Double (superscript|subscript)/, (t) => `Zwei ${t[1] === 'superscript' ? 'Hochstellungen' : 'Tiefstellungen'} hintereinander. Setze geschweifte Klammern.`],
  [/^Missing number/, 'Hier fehlt eine Zahl.'],
  [/^Illegal unit of measure/, 'Eine Längenangabe braucht eine Einheit, etwa cm oder pt.'],
  [/^Emergency stop/, 'TeX musste abbrechen.'],
  [/^TeX capacity exceeded/, 'Der Speicher von TeX reicht nicht. Meist ruft sich ein Befehl endlos selbst auf.'],
  [/^I can't find file `?([^'.]+[^'\s]*)/, (t) => `Die Datei „${t[1]}“ fehlt.`],
  [/^I can't write on file `?"?([^'"]+)/, (t) => `Die Datei „${t[1]}“ ist gesperrt. Ist sie in einem anderen Programm offen?`],
  [/File `([^']+)' not found/, (t) => `Die Datei „${t[1]}“ fehlt.`],
  [/Environment (\S+) undefined/, (t) => `Die Umgebung „${t[1]}“ gibt es nicht. Stimmt der Name, oder fehlt ein Paket?`],
  [/\\begin\{([^}]*)\} on input line (\d+) ended by \\end\{([^}]*)\}/, (t) => `\\begin{${t[1]}} aus Zeile ${t[2]} wird mit \\end{${t[3]}} geschlossen.`],
  [/\\begin\{([^}]*)\} ended by \\end\{([^}]*)\}/, (t) => `\\begin{${t[1]}} wird mit \\end{${t[2]}} geschlossen.`],
  [/Missing \\begin\{document\}/, 'Text steht vor \\begin{document}.'],
  [/Can be used only in preamble/, 'Dieser Befehl darf nur vor \\begin{document} stehen.'],
  [/Command (\S+) already defined/, (t) => `Den Befehl ${t[1]} gibt es schon. Nimm \\renewcommand oder einen anderen Namen.`],
  [/Option clash for package (\S+?)\.?$/, (t) => `Das Paket „${t[1]}“ wird zweimal mit verschiedenen Optionen geladen.`],
  [/Unknown option `?([^']+)' for package `?([^'.]+)/, (t) => `Das Paket „${t[2]}“ kennt die Option „${t[1]}“ nicht.`],
  [/There's no line here to end/, 'Ein \\\\ steht nach einer Leerzeile. Dort gibt es keine Zeile zum Umbrechen.'],
  [/Something's wrong--perhaps a missing \\item/, 'In einer Liste fehlt ein \\item.'],
  [/Unicode character (.+?) \(U\+(\w+)\)/, (t) => `Das Zeichen „${t[1]}“ kennt pdfLaTeX nicht. XeLaTeX oder LuaLaTeX helfen, einstellbar in den Einstellungen.`],
  [/Unable to load picture or PDF file|Unknown graphics extension/, 'Dieses Bild lässt sich nicht laden. Es gehen PDF, PNG und JPG.'],
  [/fontspec.*(?:cannot be found|requires either XeTeX or LuaTeX)/, 'Die Schrift fehlt, oder das Dokument braucht XeLaTeX oder LuaLaTeX.'],
  [/The font "([^"]+)" cannot be found/, (t) => `Die Schrift „${t[1]}“ ist nicht installiert.`],
]
const WARNUNGEN: Regel[] = [
  [/^Reference `([^']*)' .*undefined/, (t) => `\\ref{${t[1]}}: Dieses Label gibt es nicht.`],
  [/^Citation '?`?([^']*)' .*undefined/, (t) => `\\cite{${t[1]}}: Diese Quelle steht nicht im Literaturverzeichnis.`],
  [/^Label `([^']*)' multiply defined/, (t) => `Das Label „${t[1]}“ ist mehrfach vergeben.`],
  [/^`([^']*)' float specifier changed/, (t) => `Bild oder Tabelle passt nicht an die gewünschte Stelle („${t[1]}“).`],
  [/^Empty bibliography/, 'Das Literaturverzeichnis ist leer.'],
]
/** Folgemeldungen, die nichts Neues sagen. */
const UNNOETIG = /^There were (undefined references|multiply-defined labels)|^Label\(s\) may have changed|^Please \(re\)run|^==> Fatal error|^Font shape|^Some font shapes|^No file |^There were undefined/

function deuten(regeln: Regel[], text: string) {
  for (const [muster, wort] of regeln) {
    const t = muster.exec(text)
    if (t) return typeof wort === 'string' ? wort : wort(t)
  }
  return null
}

/** Bringt einen Pfad aus dem Log auf die Form ab Projektordner. */
export function projektpfad(roh: string, projekt: string, ordner: string): string | undefined {
  let p = roh.replace(/"/g, '').replace(/\\/g, '/')
  const wurzel = projekt.replace(/\\/g, '/').replace(/\/$/, '') + '/'
  if (/^[a-z]:\//i.test(p)) {
    if (!p.toLowerCase().startsWith(wurzel.toLowerCase())) return undefined
    p = p.slice(wurzel.length)
  } else p = (ordner ? `${ordner}/` : '') + p
  const teile: string[] = []
  for (const t of p.split('/')) {
    if (t === '..') { if (!teile.length) return undefined; teile.pop() }
    else if (t && t !== '.') teile.push(t)
  }
  return teile.includes('.texwell') ? undefined : teile.join('/')
}

/** Folgen eines fehlenden $. Sie sagen nichts Neues. */
const FOLGE = /^Extra \}, or forgotten \$|^Missing [{}] inserted/

/** `gut`: Das PDF ist entstanden, Fehler darin sind also klein. `texte`: das Projekt beim Kompilieren. */
export function auswerten(log: string, literatur: string, projekt: string, haupt: string, texte: Projekttext[] = [], gut = false): Problem[] {
  const ordner = haupt.slice(0, Math.max(0, haupt.lastIndexOf('/')))
  const liste: Problem[] = []
  const gesehen = new Set<string>()
  const dazu = (p: Problem) => {
    const s = `${p.art}|${p.text}|${p.pfad}|${p.zeile}`
    if (gesehen.has(s)) return
    gesehen.add(s)
    liste.push(p)
  }
  const ort = (roh: string | undefined) => (roh ? projektpfad(roh, projekt, ordner) : undefined)
  // TeX nennt bei Warnungen nur die Zeile. Die Datei verraten die Klammern im Log: „(datei … )“.
  const stapel: (string | undefined)[] = []
  const datei = () => stapel.findLast((d) => d !== undefined)
  const zeilen = log.replace(/\r/g, '').split('\n')

  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i]
    const mitOrt = /^((?:[A-Za-z]:)?[^:]*?\.[A-Za-z]\w*):(\d+): (.*)$/.exec(z)
    const ohneOrt = /^! (.*)$/.exec(z)
    if (mitOrt || ohneOrt) {
      let roh = (mitOrt ? mitOrt[3] : ohneOrt![1]).trim()
      let quelle = ''
      const paket = /^(?:LaTeX|(?:Package|Class) (\S+)|LaTeX (\S+)) Error: (.*)$/.exec(roh)
      if (paket) { quelle = paket[1] ?? ''; roh = paket[3] }
      // Bis zur Stelle „l.12 …“ lesen. Dort steht, was TeX zuletzt gesehen hat.
      let stelle: RegExpExecArray | null = null
      let bis = i
      for (let k = i + 1; k < Math.min(zeilen.length, i + 40) && !stelle; k++) {
        if (/^! |^(?:[A-Za-z]:)?[^:(]+\.\w+:\d+: /.test(zeilen[k])) break
        stelle = /^l\.(\d+) ?(.*)$/.exec(zeilen[k])
        if (stelle) bis = k
      }
      if (UNNOETIG.test(roh) || (/^Emergency stop/.test(roh) && liste.some((p) => p.art === 'fehler'))) { i = bis; continue }
      let text = deuten(FEHLER, roh) ?? roh
      if (/^Undefined control sequence/.test(roh)) {
        const befehl = /\\(?:[A-Za-z@]+\*?|.)\s*$/.exec(stelle?.[2] ?? '')?.[0].trim()
        text = befehl === '\\private' ? 'LaTeX kennt \\private noch nicht. Schreib in die Hauptdatei vor \\begin{document}: \\providecommand{\\private}[1]{#1}'
          : befehl ? `Den Befehl ${befehl} gibt es nicht. Tippfehler, oder fehlt ein Paket?` : 'Unbekannter Befehl. Tippfehler, oder fehlt ein Paket?'
      }
      const nr = Number(mitOrt?.[2] ?? stelle?.[1])
      const pfad = mitOrt ? ort(mitOrt[1]) : datei()
      const genau = texte.length ? ursache(roh, pfad, nr || undefined, ausschnitte(zeilen.slice(i + 1, bis + 2)), texte) : null
      const wo = genau ?? { pfad, zeile: nr || undefined }
      const davor = liste.findLast((p) => p.art === 'fehler')
      if (FOLGE.test(roh) && davor?.original.includes('Missing $') && (!wo.pfad || (davor.pfad === wo.pfad && Math.abs((davor.zeile ?? 0) - (wo.zeile ?? 0)) < 3))) { i = bis; continue }
      dazu({
        art: 'fehler', text, original: (quelle ? `${quelle}: ` : '') + roh + (stelle?.[2] ? `\n${stelle[2].trim()}` : ''),
        ...wo,
      })
      i = bis
      continue
    }
    const warnung = /^(?:LaTeX|pdfTeX|(?:Package|Class) (\S+)|LaTeX Font) [Ww]arning(?: \([^)]*\))?: (.*)$/.exec(z)
    if (warnung) {
      let roh = warnung[2]
      // Fortsetzungen stehen als „(paket)      Text“ in den nächsten Zeilen.
      while (warnung[1] && zeilen[i + 1]?.startsWith(`(${warnung[1]})`)) roh += ' ' + zeilen[++i].slice(warnung[1].length + 2).trim()
      if (UNNOETIG.test(roh) || z.startsWith('LaTeX Font')) continue
      const nr = /on input line (\d+)/.exec(roh)
      const rein = roh.replace(/ on input line \d+\.?$/, '').trim()
      const name = /^(Reference|Citation|Label) '?`?([^']*)'/.exec(roh), zeile = nr ? Number(nr[1]) : undefined
      const genau = name && namensstelle(({ Reference: 'ref', Citation: 'cite', Label: 'label' } as const)[name[1] as 'Label'], name[2], datei(), zeile, texte)
      dazu({ art: 'warnung', text: deuten(WARNUNGEN, roh) ?? (warnung[1] ? `${warnung[1]}: ${rein}` : rein), original: roh, ...(genau ?? { pfad: datei(), zeile }) })
      continue
    }
    const kasten = /^(Overfull|Underfull) \\([hv])box \((.*?)\).*?(?:at lines? (\d+)|has occurred|detected)/.exec(z)
    if (kasten) {
      const zuViel = /([\d.]+)pt too/.exec(kasten[3])
      // Kleine Abweichungen sieht niemand.
      if (kasten[1] === 'Overfull' && kasten[2] === 'h' && Number(zuViel?.[1]) >= 1)
        dazu({ art: 'hinweis', text: `Eine Zeile ragt ${(Number(zuViel![1]) * 0.3515).toFixed(1).replace('.', ',')} mm über den Rand.`, original: z, pfad: datei(), zeile: kasten[4] ? Number(kasten[4]) : undefined })
      // Danach zeigt TeX den Text der Zeile, mit beliebigen Klammern.
      if (kasten[2] === 'h' && zeilen[i + 1]) i++
      continue
    }
    // Klammern mitzählen. Nur „(pfad.endung“ öffnet eine Datei.
    for (let k = 0; k < z.length; k++) {
      if (z[k] === ')') stapel.pop()
      else if (z[k] === '(') {
        const auf = /^\(("[^"]+"|(?:[A-Za-z]:)?[^()"<>|*?]*?\.[A-Za-z]\w{0,9})(?=[\s()[\]<{]|$)/.exec(z.slice(k))
        const pfad = auf && /[./\\]/.test(auf[1]) ? ort(auf[1]) : undefined
        stapel.push(pfad)
        if (auf) k += auf[0].length - 1
      }
    }
  }

  const bib = literatur.replace(/\r/g, '')
  for (const [, art, roh] of bib.matchAll(/^(?:\[\d+\] )?(?:\S+> )?(ERROR|WARN) - (.*)$/gm)) {
    const fehlt = /find a database entry for '([^']+)'/.exec(roh)
    const quelle = /Cannot find '([^']+)'/.exec(roh)
    // Fehlende Quellen meldet schon LaTeX, mit Zeile.
    if (fehlt) continue
    dazu({ art: art === 'ERROR' ? 'fehler' : 'warnung', text: quelle ? `Die Literaturdatei „${quelle[1]}“ fehlt.` : `Literatur: ${roh}`, original: `Biber: ${roh}`, ...(quelle && namensstelle('datei', quelle[1], undefined, undefined, texte)) })
  }
  if (/^White space in argument/m.test(bib))
    dazu({ art: 'fehler', text: 'BibTeX verträgt bei \\include keine Leerzeichen im Pfad. Benenne den Ordner um, oder nimm \\input statt \\include.', original: 'White space in argument' })
  for (const [, roh, nr, pfad] of bib.matchAll(/^(.+?)---line (\d+) of file (.+\.bib)$/gm))
    dazu({ art: 'fehler', text: `In der Literaturdatei stimmt etwas nicht: ${roh}`, original: roh, pfad: ort(pfad), zeile: Number(nr) })
  for (const [, name] of bib.matchAll(/^I couldn't open (?:database|style) file (.+)$/gm))
    dazu({ art: 'fehler', text: `Die Datei „${name}“ für die Literatur fehlt.`, original: `I couldn't open file ${name}` })

  // Ein % schneidet den Rest der Angabe ab. Was TeX danach meldet, ist nur Durcheinander.
  const abgeschnitten = literaturstellen(texte, '%')
  if (abgeschnitten.length) {
    const ende = (p: Problem) => p.art === 'fehler' && /\\(printbibliography|bibliography\b|end\s*\{document\})/.test(texte.find((t) => t.pfad === p.pfad)?.text.split('\n')[(p.zeile ?? 0) - 1] ?? '')
    liste.splice(0, liste.length, ...liste.filter((p) => !ende(p) && (p.pfad || p.art !== 'fehler')))
    for (const o of abgeschnitten) liste.push({ art: 'fehler', text: 'Ein % in der Quelle schneidet den Rest ab. Schreib \\%.', original: '% in der Literatur', ...o })
  }
  // Das & in Quellen setzt Texwell richtig. Anderswo, etwa bei Overleaf, würde es fehlen.
  const gleich = (o: Ort) => liste.some((p) => p.pfad === o.pfad && p.zeile === o.zeile && p.von === o.von)
  for (const o of literaturstellen(texte, '&')) if (!gleich(o)) liste.push({ art: 'klein', text: 'Ein & in der Quelle gehört als \\& geschrieben. In diesem PDF steht es richtig.', original: '& in der Literatur', ...o })
  if (gut) for (const p of liste) if (p.art === 'fehler') p.art = 'klein'

  const rang = { fehler: 0, klein: 1, warnung: 2, hinweis: 3 }
  return liste.sort((a, b) => rang[a.art] - rang[b.art])
}
