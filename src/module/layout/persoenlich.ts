// Ersetzt den Namen des Verfassers, Titel, Nummern und Daten durch Platzhalter. Universität, Betreuende und
// Prüfende bleiben, sie gehören zum Deckblatt. Erkennt nicht alles, deshalb zeigt die
// Oberfläche danach jede Stelle (stellen), die noch im Gerüst steht.
import { argument, befehlAb, kommentarEnde, option, schwanz } from './latex'

export type Sprache = 'de' | 'en'
type Art = 'name' | 'nachname' | 'titel' | 'untertitel' | 'matrikel' | 'datum' | 'kontakt' | 'stichworte'
export const PLATZHALTER: Record<Sprache, Record<Art, string>> = {
  de: { name: 'Vorname Nachname', nachname: 'Nachname', titel: 'Titel der Arbeit', untertitel: 'Untertitel', matrikel: '0000000', datum: 'TT.MM.JJJJ', kontakt: 'name@example.org', stichworte: 'Stichworte' },
  en: { name: 'First Last', nachname: 'Last', titel: 'Title of the Thesis', untertitel: 'Subtitle', matrikel: '0000000', datum: 'DD.MM.YYYY', kontakt: 'name@example.org', stichworte: 'Keywords' },
}

/** Befehle, die Angaben zur Person oder zur Arbeit tragen, etwa `\author` oder `\newcommand{\matrikelnummer}`. */
const BEFEHLE: [RegExp, Art][] = [
  [/^(unter|sub)(titel|title)$/i, 'untertitel'],
  [/^(my|mein|the|thesis)?(kurz|short|haupt|arbeits)?(titel|title|thema|topic)(der|of)?(arbeit|thesis|de|en)?$|^(ge|eng)(title|titel)$/i, 'titel'],
  [/matrikel|^matr?(nr)?$|student(id|number|no)$/i, 'matrikel'],
  [/^(my|mein|the|thesis)?(vor|nach|first|last|sur|full|student|autoren)?(name|namen)$|^(my|mein|the|thesis)?(autor(in|en)?|authors?|verfasser(in)?|student(in)?|bearbeiter(in)?|(gruppen)?mitglied|teilnehmer(in)?)(name)?$/i, 'name'],
  [/datum$|^date$|abgabe(termin|tag)?$|submission(date)?$|deadline|geburt|birth/i, 'datum'],
  [/e?mail$|adresse|address|anschrift|telefon|phone|wohnort|strasse/i, 'kontakt'],
]
/** Bei mehreren Personen hängt oft eine Zahl daran: `\AutorEins`, `\matrB`. */
const ZAHL = /(eins|zwei|drei|vier|fuenf|sechs|one|two|three|four|five|six|(?<=[a-z])([A-H]|I{1,3}|IV|VI?))$/
export const artVon = (name: string) => {
  const rein = name.replace('*', ''), ohne = rein.replace(/(Eins|Zwei|Drei|Vier|Fuenf|Sechs|One|Two|Three|Four|Five|Six)$/, (z) => z.toLowerCase()).replace(ZAHL, '')
  return BEFEHLE.find(([r]) => r.test(rein) || r.test(ohne))?.[1]
}
const SCHLUESSEL: Record<string, Art> = { pdftitle: 'titel', pdfauthor: 'name', pdfsubject: 'untertitel', pdfkeywords: 'stichworte', pdfcreator: 'name' }

const MONAT = 'Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|January|February|March|May|June|July|October|December|Jan|Feb|Aug|Sept?|Okt|Oct|Nov|Dez|Dec'
/** Abstand in einem Datum, auch geschützt oder schmal. */
const L = String.raw`(?:\\[,;: ]|[\s~])*`, JAHR = String.raw`(?:19|20)\d\d`
const DATUM = new RegExp([
  String.raw`\b\d{1,2}\.${L}\d{1,2}\.${L}(?:${JAHR}|\d\d)\b`, String.raw`\b\d{1,2}/\d{1,2}/(?:${JAHR}|\d\d)\b`, String.raw`\b${JAHR}-\d\d-\d\d\b`,
  String.raw`(?:\b(?:im|in) )?(?:\b\d{1,2}(?:\.|st|nd|rd|th)?${L})?\b(?:${MONAT})\b\.?(?:${L}\d{1,2}(?:st|nd|rd|th)?,)?${L}${JAHR}\b`,
].join('|'), 'g')
/** Befehle, die ein Datum setzen. */
const DATUMSBEFEHL = /(?<!command\*?\s*\{?\s*|def\s*)\\(?:(?:today|heute|DTMtoday|monthyear|monthyeardate)(?![a-zA-Z@])(?:\{\})?|(?:DTMdate|DTMDate)\s*\{[^{}]*\}|(?:formatdate|DTMdisplaydate|DTMDisplaydate)(?:\s*\{[^{}]*\}){3,4})/g
/** Nur ein Jahr oder ein Ort mit Jahr, wie unten auf vielen Deckblättern. Ein Semester ist kein Datum. */
const NUR_JAHR = /^(?![^]*(?:semester|\b(?:ws|ss|sose|wise)\b))([^\d]{0,40}?[\s,]*)(?:19|20)\d\d$/i
export const MAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g
const NUMMER = /(?<![\d.,])\d{5,}(?![\d.,]*\d)/g
const PERSON = /\b(?:Prof|Dr|Dipl|Priv|PD|Ph\.?\s?D|M\.\s?Sc|B\.\s?Sc|M\.\s?A|B\.\s?A|M\.\s?Eng|B\.\s?Eng)\b\.?[^\d]*\p{Lu}\p{Ll}+/u
const BESCHRIFTUNG: [RegExp, Art | 'bleibt'][] = [
  [/\bmatr(ikel|\b)|student (id|number|no)/i, 'matrikel'],
  [/gutachter|betreu|prüfer|supervis|examiner|referent|advisor|\btutor/i, 'bleibt'],
  [/\b(vorgelegt|eingereicht|erstellt|verfasst|geschrieben|angefertigt|submitted|presented|written)\b.*\b(von|durch|by)$|^(von|by)$|^(verfasser|autor|author|name|vorname|nachname|bearbeiter|student)(\s*\/?\s*-?\*?in|en|s)?$/i, 'name'],
  [/datum$|^abgabe|^date\b|^(eingereicht|vorgelegt|submitted) (am|on)$|geburts|^geboren/i, 'datum'],
  [/e-?mail|anschrift|adresse|address|telefon|phone/i, 'kontakt'],
  [/^(thema|titel|title|topic)$/i, 'titel'],
]
export const beschriftung = (t: string) => { const rein = t.replace(/[:\s]+$/, '').trim(); return rein.length < 60 ? BESCHRIFTUNG.find(([r]) => r.test(rein))?.[1] : undefined }
/** Groß gesetzt, aber kein Titel. */
const KEIN_TITEL = /arbeit$|thesis$|dissertation|bericht$|report$|protokoll|universit|hochschule|fakult|faculty|fachgebiet|fachbereich|institut|department|lehrstuhl|studiengang/i

/** Diese Befehle ändern nur das Aussehen. Zwischen Beschriftung und Wert stören sie nicht. */
const NUR_FORM = /^(text\w\w|textbf|textit|emph|bf\w*|it\w*|sc\w*|sf\w*|tt\w*|rm\w*|md\w*|normalfont|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|centering|raggedright|raggedleft|noindent|par|[hv]space\*?|[hv]fill|hfil|rule|quad|qquad|smallskip|medskip|bigskip|begin|end|color|textcolor|fontsize|selectfont|usekomafont|[,;:! ]|\\|raisebox|makebox|parbox|mbox|strut|underline|MakeUppercase|uppercase|hline|toprule|midrule|bottomrule|null|linebreak|newline|setlength|linespread)$/
/** Ihre Argumente sind kein Text. */
const OHNE_TEXT = /^([hv]space\*?|rule|setlength|addtolength|includegraphics\*?|includepdf|includesvg|input|include|subfile|label|ref|pageref|eqref|cite\w*|color|fontsize|usekomafont|pagestyle|thispagestyle|pagenumbering|setcounter|addtocounter|newgeometry|setstretch|linespread|bibliography\w*|printbibliography|graphicspath|let|(re)?newcommand\*?|def|fontfamily|selectlanguage|vskip|hskip|KOMAoptions?|fancyhf|hypersetup|definecolor|colorlet|cmidrule|cline|enlargethispage\*?|\\|usepackage|RequirePackage)$/
/** Beim ersten Argument stehen Maße, danach kommt Text. */
const ERST_MASS = /^(raisebox|makebox|parbox|textcolor|resizebox|scalebox|colorbox|multicolumn|addcontentsline|rotatebox)$/
const GROESSEN = ['tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge']
const MASS = /^[-+\d.,\s*]*(cm|mm|pt|em|ex|in|bp)?$/

type Fragment = { von: number; bis: number; text: string; groesse: number; /** Davor stand ein eigener Befehl. */ makro: boolean; /** Platz in einer Tabelle. */ tafel: number; reihe: number; spalte: number }

/** Alle Textstücke, zerlegt an Befehlen, Klammern, Spalten und Zeilenumbrüchen. */
export function fragmente(t: string, ab = 0): Fragment[] {
  const liste: Fragment[] = [], stapel: number[] = []
  let groesse = 4, von = -1, makro = false, i = ab, tafel = 0, reihe = 0, spalte = 0
  const schluss = (bis: number) => {
    if (von >= 0) {
      const roh = t.slice(von, bis), links = roh.length - roh.trimStart().length, text = roh.trim()
      if (/[\p{L}\d]/u.test(text) && (!MASS.test(text) || /^\d{4,}$|^\d{1,4}[-./]\d{1,2}[-./]\d{2,4}$/.test(text))) { liste.push({ von: von + links, bis: von + links + text.length, text, groesse, makro, tafel, reihe, spalte }); makro = false }
    }
    von = -1
  }
  const ueber = (n: number) => { while (n-- > 0) { const a = argument(t, i); if (!a) return; i = a.bis } }
  while (i < t.length) {
    const c = t[i]
    if (c === '%') { schluss(i); i = kommentarEnde(t, i); continue }
    if (c === '{') { schluss(i++); stapel.push(groesse); continue }
    if (c === '}') { schluss(i++); groesse = stapel.pop() ?? groesse; continue }
    if (c === '&' || c === '$') {
      schluss(i++)
      if (c === '&') spalte++
      if (c === '$') { const e = t.indexOf('$', i); i = e < 0 ? t.length : e + 1 }
      continue
    }
    if (c === '\n' && /^\n[ \t]*\n/.test(t.slice(i, i + 200))) { schluss(i++); continue }
    if (c !== '\\') { if (von < 0) von = i; i++; continue }
    const b = befehlAb(t, i)
    // Umlaute, geschützte Zeichen und schmale Abstände gehören zum Wort.
    if (/^["'`^~&%#_$,\- ]$/.test(b.name) || /^(ss|ldots|dots|textendash|glqq|grqq)$/.test(b.name)) { if (von < 0) von = i; i = b.bis; continue }
    schluss(i)
    i = b.bis
    const name = b.name
    if (name === '\\' || name === 'tabularnewline') { reihe++; spalte = 0 }
    if (name === 'begin' || name === 'end') { tafel++; spalte = 0 }
    if (GROESSEN.includes(name)) groesse = GROESSEN.indexOf(name)
    if (!NUR_FORM.test(name) && !OHNE_TEXT.test(name)) makro = true
    for (let o = option(t, i); o; o = option(t, i)) i = o.bis
    if (name === 'begin' || name === 'end') {
      // Zeichnungen sind kein Text.
      const bild = name === 'begin' && /^\{(tikzpicture|picture|pspicture|axis)\}/.exec(t.slice(i, i + 20)), e = bild ? t.indexOf(`\\end${bild[0]}`, i) : -1
      if (bild && e > 0) { i = e + bild[0].length + 4; continue }
      if (name === 'begin') stapel.push(groesse)
      else groesse = stapel.pop() ?? groesse
      ueber(1)
      if (name === 'begin') for (let a = option(t, i) ?? argument(t, i); a; a = option(t, i) ?? argument(t, i)) i = a.bis
    } else if (/^([hv]space\*?|[hv]skip)$/.test(name)) ueber(1)
    else if (OHNE_TEXT.test(name)) i = Math.max(i, name === '\\' ? i : schwanz(t, i, /length|command|def/.test(name)))
    else if (ERST_MASS.test(name)) { ueber(/^(resizebox|multicolumn|addcontentsline)$/.test(name) ? 2 : 1); while (option(t, i)) i = option(t, i)!.bis }
  }
  schluss(t.length)
  return liste
}

/** Kurze Kommentare helfen beim Lesen. Lange und alles mit Daten darin fällt weg. */
export const kommentarOk = (t: string) => t.length <= 90 && !/\\[a-zA-Z]+.*\{/.test(t) && !t.match(MAIL) && !t.match(NUMMER) && !t.match(DATUM) && !PERSON.test(t)

const nurBefehle = (t: string) => !/[\p{L}\d]/u.test(t.replace(/\\[a-zA-Z@]+/g, ''))
const muster = (t: string) => t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')

type Tausch = { von: number; bis: number; text: string }
const tauschen = (t: string, liste: Tausch[]) => [...liste].sort((a, b) => b.von - a.von).reduce((aus, x) => aus.slice(0, x.von) + x.text + aus.slice(x.bis), t)

export function ersetzen(dateien: Record<string, string>, haupt: string, sprache: Sprache): Record<string, string> {
  const P = PLATZHALTER[sprache], bekannt = new Map<string, string>()
  const merken = (wert: string, art: Art) => {
    const rein = wert.replace(/\s+/g, ' ').trim()
    if (art === 'datum' || rein.length < 4 || nurBefehle(rein) || Object.values(P).includes(rein)) return
    if (!/[{}]/.test(rein)) bekannt.set(rein, P[art])
    if (art !== 'name') return
    for (const person of rein.split(/\\and|\\\\|[,;&]|\bund\b|\band\b/)) {
      const w = person.replace(/\\[a-zA-Z]+|[{}]/g, ' ').trim().split(/\s+/)
      if (w.length < 2 || w.length > 5) continue
      bekannt.set(w.join(' '), P.name)
      if (w.at(-1)!.length > 3 && /^\p{Lu}/u.test(w.at(-1)!)) bekannt.set(w.at(-1)!, P.nachname)
    }
  }

  // 1. Angaben in Befehlen: \author{…}, \newcommand{\matrikelnummer}{…}, pdfauthor={…}
  const aus: Record<string, string> = {}
  for (const [pfad, roh] of Object.entries(dateien)) {
    // Auch ein Datum, das LaTeX selbst einsetzt, soll sichtbar ein Platzhalter sein.
    const t = /\.(tex|ltx)$/i.test(pfad) ? roh.replace(DATUMSBEFEHL, P.datum) : roh
    const liste: Tausch[] = []
    for (let i = t.indexOf('\\'); i >= 0 && i < t.length; i = t.indexOf('\\', i)) {
      const b = befehlAb(t, i)
      let art: Art | undefined, a = null as ReturnType<typeof argument>
      if (/^((re)?new|provide)command\*?$|^def$/.test(b.name)) {
        const m = /^\s*\{?\s*\\([a-zA-Z@]+)\s*\}?/.exec(t.slice(b.bis, b.bis + 80))
        art = m ? artVon(m[1]) : undefined
        if (m && art && !option(t, b.bis + m[0].length)) a = argument(t, b.bis + m[0].length)
      } else if ((art = artVon(b.name)) && !/^the/.test(b.name)) {
        const o = option(t, b.bis)
        a = argument(t, o?.bis ?? b.bis)
      }
      if (a && art && a.text.trim() && !nurBefehle(a.text) && !/#\d/.test(a.text)) {
        merken(a.text, art)
        liste.push({ von: a.von, bis: a.bis - 1, text: P[art] })
        i = a.bis
      } else i = b.bis
    }
    for (const m of t.matchAll(/\b(pdftitle|pdfauthor|pdfsubject|pdfkeywords|pdfcreator)\s*=\s*/g)) {
      const ab = m.index + m[0].length, a = t[ab] === '{' ? argument(t, ab) : null
      const wert = a ? a.text : /^[^,\n}\]]*/.exec(t.slice(ab))![0], art = SCHLUESSEL[m[1]]
      if (!wert.trim() || nurBefehle(wert)) continue
      if (art !== 'stichworte') merken(wert, art)
      liste.push(a ? { von: a.von, bis: a.bis - 1, text: P[art] } : { von: ab, bis: ab + wert.length, text: P[art] })
    }
    // Was in einer anderen Ersetzung steckt, zählt nicht doppelt.
    aus[pfad] = tauschen(t, liste.filter((x) => !liste.some((y) => y !== x && y.von <= x.von && y.bis >= x.bis)))
  }

  // 2. Deckblatt und Erklärung: Beschriftungen, Titel in groß, akademische Grade, Daten, Nummern
  for (const [pfad, t] of Object.entries(aus)) {
    if (!/\.(tex|ltx)$/i.test(pfad)) continue
    const beginn = /\\begin\s*\{document\}/.exec(t)
    if (!beginn && /\\(usepackage|RequirePackage)\b/.test(t)) continue
    const liste: Tausch[] = [], teile = fragmente(t, beginn ? beginn.index + beginn[0].length : 0)
    const deckblatt = /\\begin\s*\{titlepage\}/.test(t) || (pfad !== haupt && !/\\(chapter|section)\b/.test(t))
    const gross = deckblatt ? Math.max(4, ...teile.filter((f) => !KEIN_TITEL.test(f.text) && !beschriftung(f.text)).map((f) => f.groesse)) : 99
    let offen: Art | undefined, titel = '', nachTitel = false, untertitel = false
    // Kopf einer Tabelle wie „Name & Matrikelnummer“: Was darunter steht, gehört zur Spalte.
    let tafel = { nr: -1, reihe: -1, arten: new Map<number, Art | 'bleibt'>() }
    for (const f of teile) {
      const setze = (text: string, art: Art, von = f.von) => { merken(t.slice(von, f.bis), art); liste.push({ von, bis: f.bis, text }) }
      if (f.makro) offen = undefined
      if (Object.values(P).includes(f.text)) { offen = undefined; continue }
      // Hinter „Betreuer:“ bleibt alles stehen.
      const doppel = /^([^:]{2,60}:)\s*(\S[^]*)$/.exec(f.text), art = doppel && beschriftung(doppel[1])
      if (art === 'bleibt') { offen = undefined; continue }
      if (doppel && art) { setze(P[art], art, f.bis - doppel[2].length); offen = undefined; continue }
      const von = /^(.*\b(?:vorgelegt|eingereicht|erstellt|verfasst|angefertigt|submitted|presented|written)\b.*?\b(?:von|by))\s+(\p{Lu}[^]*)$/u.exec(f.text)
      if (von && f.text.length < 120) { setze(P.name, 'name', f.bis - von[2].length); continue }
      const eigene = beschriftung(f.text)
      if (tafel.nr !== f.tafel) tafel = { nr: f.tafel, reihe: f.reihe, arten: new Map() }
      if (eigene && f.reihe === tafel.reihe) tafel.arten.set(f.spalte, eigene)
      const spalte = tafel.arten.size > 1 && f.reihe > tafel.reihe ? tafel.arten.get(f.spalte) : undefined
      if (spalte && !eigene) { if (spalte !== 'bleibt') setze(P[spalte], spalte); offen = undefined; continue }
      if (eigene) { offen = eigene === 'bleibt' ? undefined : eigene; continue }
      // Andere Spalten im Kopf der Tabelle, etwa „Fach“.
      if (tafel.arten.size > 1 && f.reihe === tafel.reihe) { offen = undefined; continue }
      if (offen && f.text.length < 160) {
        setze(P[offen], offen)
        offen = undefined
        continue
      }
      if (f.groesse === gross && gross > 4 && !KEIN_TITEL.test(f.text) && !PERSON.test(f.text)) { setze(titel ? '' : P.titel, 'titel'); titel += ` ${f.text}`; nachTitel = true; continue }
      // Direkt unter dem Titel und noch groß: der Untertitel, auch über mehrere Zeilen.
      if (nachTitel && f.groesse >= 6 && !KEIN_TITEL.test(f.text) && !PERSON.test(f.text)) { setze(untertitel ? '' : P.untertitel, 'untertitel'); untertitel = true; continue }
      nachTitel = false
      const neu = f.text.replace(DATUM, () => P.datum).replace(deckblatt ? NUR_JAHR : /(?!)/, (_, ort: string) => ort + P.datum).replace(MAIL, P.kontakt).replace(NUMMER, P.matrikel)
      if (neu !== f.text) liste.push({ von: f.von, bis: f.bis, text: neu })
    }
    if (titel) merken(titel, 'titel')
    aus[pfad] = tauschen(t, liste)
  }

  // 3. Alles, was dabei gefunden wurde, auch an allen anderen Stellen. Das Längste zuerst.
  const werte = [...bekannt].sort((a, b) => b[0].length - a[0].length)
  if (werte.length) {
    // Dateinamen bleiben, sonst fehlt danach die Datei.
    const alle = new RegExp(`\\\\(?:input|include|subfile|include(?:graphics|pdf|svg)|addbibresource)\\*?\\s*(?:\\[[^\\]]*\\]\\s*)?\\{[^{}]*\\}|(?<![\\p{L}\\d\\\\])(?:${werte.map(([w]) => muster(w)).join('|')})(?![\\p{L}\\d])`, 'gu')
    for (const pfad of Object.keys(aus)) if (!/\.bib$/i.test(pfad)) aus[pfad] = aus[pfad].replace(alle, (m) => bekannt.get(m.replace(/\s+/g, ' ')) ?? m)
  }
  return aus
}

export type Stelle = { pfad: string; von: number; bis: number; text: string; art: 'text' | 'platzhalter' | 'kommentar' }
const VORGABEN = new Set(['Kapitel', 'Abschnitt', 'Unterabschnitt', 'Absatz', 'Teil', 'Hier steht dein Text.', 'Chapter', 'Section', 'Subsection', 'Paragraph', 'Part', 'Your text goes here.', 'document', 'titlepage'])

/** Jeder Text, der im Gerüst zu lesen ist, für die Durchsicht. */
export function stellen(dateien: Record<string, string>): Stelle[] {
  const eigene = new Set(Object.values(PLATZHALTER).flatMap((p) => Object.values(p)))
  const art = (t: string) => ([...eigene].some((p) => t.includes(p)) ? 'platzhalter' as const : 'text' as const)
  return Object.entries(dateien).flatMap(([pfad, t]) => {
    if (!/\.(tex|ltx)$/i.test(pfad)) return []
    const beginn = /\\begin\s*\{document\}/.exec(t), liste: Stelle[] = []
    const kopf = beginn ? t.slice(0, beginn.index) : /\\(usepackage|RequirePackage)\b/.test(t) ? t : ''
    // Vom Vorspann zählt nur, was später im Dokument zu lesen ist.
    for (const m of kopf.matchAll(/\\([a-zA-Z]+)/g)) {
      const def = /^((re)?new|provide)command$/.test(m[1]) ? /^\*?\s*\{?\s*\\([a-zA-Z]+)\s*\}?/.exec(kopf.slice(m.index + m[0].length)) : null
      if (!def && !artVon(m[1]) && !/^(subject|publishers|titlehead|institute|dedication|(up|low)ertitleback|fancy(head|foot)|[ico](head|foot)|[lcr](head|foot))$/.test(m[1])) continue
      const ab = m.index + m[0].length + (def?.[0].length ?? 0), a = argument(kopf, option(kopf, ab)?.bis ?? ab)
      if (!a || /#\d/.test(a.text) || (def && !artVon(def[1]) && !/^[^\\$#_^=]*\p{L}{3}[^\\$#_^=]*$/u.test(a.text))) continue
      for (const f of fragmente(a.text)) liste.push({ pfad, von: a.von + f.von, bis: a.von + f.bis, text: f.text, art: art(f.text) })
    }
    for (const m of t.matchAll(/(?<!\\)%([^\n]*)/g)) if (/\p{L}{3}/u.test(m[1]) && !/!\s*TEX/i.test(m[1])) liste.push({ pfad, von: m.index + 1, bis: m.index + m[0].length, text: m[1], art: 'kommentar' })
    if (beginn || !kopf) for (const f of fragmente(t, beginn ? beginn.index + beginn[0].length : 0)) if (!VORGABEN.has(f.text)) liste.push({ pfad, von: f.von, bis: f.bis, text: f.text, art: art(f.text) })
    return liste
  })
}
