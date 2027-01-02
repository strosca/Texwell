// Macht aus einem Projekt ein Gerüst: Aussehen, Deckblatt, Erklärung und Verzeichnisse bleiben, der Text fällt weg.
// Von den Überschriften bleiben nur die gewählten, ohne Wahl stehen dort Kapitel und Abschnitt als Muster. Persönliches wird zu Platzhaltern (persoenlich.ts). Alles auf diesem PC.
import type { Projekttext } from '../../gemeinsam/rust'
import { kandidaten, pfadeInZeile } from '../editor/pfadsuche'
import { hauptdateiRaten } from '../projekt/index'
import { argument, befehlAb, kommentarEnde, option, schwanz, ueberschriftbefehle, type Stueck } from './latex'
import { ersetzen, kommentarOk, type Sprache } from './persoenlich'
import { QUELLE } from './probe'

export type Abgeleitet = {
  haupt: string
  dateien: Record<string, string>
  /** Bilder, Schriften und Ähnliches, die unverändert mitkommen: neuer Pfad zu Pfad im Projekt. */
  beilagen: Record<string, string>
  hinweise: string[]
  kapitel: Kapitel[]
  auswahl: number[]
}

const EBENEN = ['part', 'chapter', 'addchap', 'section', 'addsec', 'subsection', 'subsubsection', 'paragraph', 'subparagraph']
/** Eine Überschrift des Projekts, zum Auswählen. `rang`: 1 ist ein Kapitel, 2 ein Abschnitt. */
export type Kapitel = { titel: string; rang: number; /** Gehört in jede Arbeit, etwa eine Zusammenfassung. */ ueblich: boolean; anhang: boolean }
const RANG: Record<string, number> = { part: 0, chapter: 1, addchap: 1, section: 2, addsec: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 5 }

/** Alles, was unter einer Überschrift hängt. */
export function darunter(kapitel: Kapitel[], nr: number) {
  const liste: number[] = []
  for (let i = nr + 1; i < kapitel.length && kapitel[i].rang > kapitel[nr].rang; i++) liste.push(i)
  return liste
}
export function darueber(kapitel: Kapitel[], nr: number) {
  const liste: number[] = []
  for (let i = nr - 1, rang = kapitel[nr].rang; i >= 0; i--) if (kapitel[i].rang < rang) { liste.push(i); rang = kapitel[i].rang }
  return liste
}

/** Ohne Wahl: ein Kapitel mit dem ersten Abschnitt darunter. Die Stellen kommen aus dem Projekt, damit eigene Befehle für Überschriften bleiben. */
function muster(kapitel: Kapitel[]): number[] {
  const eigene = kapitel.filter((k) => !k.ueblich && k.rang > 0), oben = Math.min(...(eigene.length ? eigene : kapitel).map((k) => k.rang))
  const ebenen = (i: number) => new Set(darunter(kapitel, i).map((n) => kapitel[n].rang)).size
  const bestes = kapitel.map((_, i) => i).filter((i) => kapitel[i].rang === oben && !kapitel[i].ueblich)
    .sort((a, b) => Number(kapitel[a].anhang) - Number(kapitel[b].anhang) || Math.min(2, ebenen(b)) - Math.min(2, ebenen(a)) || a - b)[0]
  return bestes === undefined ? [] : [bestes, ...darunter(kapitel, bestes).slice(0, 1)]
}

/** Die Überschrift ohne das, was am Text hängt: Labels, Fußnoten, Zitate, Abkürzungen aus dem Glossar. */
function echterTitel(t: string) {
  let aus = ''
  for (let i = 0; i < t.length;) {
    if (t[i] !== '\\') { aus += t[i++]; continue }
    const b = befehlAb(t, i)
    if (/^(label|footnote|[a-zA-Z]*cite[a-zA-Z]*|index|todo)\*?$/.test(b.name)) { i = schwanz(t, b.bis); continue }
    const a = /^(gls|Gls|glspl|ac|acs|acl|acf|acrshort|acrlong|acrfull)\*?$/.test(b.name) ? argument(t, b.bis) : null
    aus += a ? a.text : t.slice(i, b.bis)
    i = a?.bis ?? b.bis
  }
  return aus.replace(/\s+/g, ' ').trim()
}

/** Welches Argument eines Befehls die Überschrift ist. */
type Kopf = { ebene: string; zahl: number; titel: number }
const NAMEN: Record<Sprache, Record<string, string>> = {
  de: { part: 'Teil', chapter: 'Kapitel', addchap: 'Kapitel', section: 'Abschnitt', addsec: 'Abschnitt', subsection: 'Unterabschnitt', subsubsection: 'Unterabschnitt', paragraph: 'Absatz', subparagraph: 'Absatz', text: 'Hier steht dein Text.' },
  en: { part: 'Part', chapter: 'Chapter', addchap: 'Chapter', section: 'Section', addsec: 'Section', subsection: 'Subsection', subsubsection: 'Subsection', paragraph: 'Paragraph', subparagraph: 'Paragraph', text: 'Your text goes here.' },
}
/** Überschrift und Text gehören zum Gerüst. */
const FORMSACHE = /eidesstatt|selbstst.{1,4}ndigkeit|sperrvermerk|affidavit|^erkl.{1,3}rung( zur\b.*)?$|^(statutory )?declaration\b|statement of (authorship|originality)|inhaltsverzeichnis|literatur(verzeichnis)?$|quellenverzeichnis|abbildungsverzeichnis|tabellenverzeichnis|^(table of )?contents$|^references$|^bibliography$|^list of/i
/** Nur die Überschrift gehört zum Gerüst, der Text darunter nicht. */
const UEBLICH = /verzeichnis$|^(anhang|appendix|abstract|zusammenfassung|kurzfassung|danksagung|vorwort|acknowledge?ments?|preface|glossar|glossary|symbole|nomenklatur|nomenclature|abk.{1,3}rzungen|abbreviations)$/i

/** Danach beginnt wieder das Gerüst. */
const ENDE = /^(appendix|tableofcontents|listof\w+|print(bibliography|glossar\w*|acronyms|index|nomenclature|noidx\w*)|bibliography|bibliographystyle|(front|main|back)matter|pagenumbering|end)$/
/** Bleibt auch mitten im Text, sonst passt das Aussehen danach nicht mehr. */
const FORM = /^(pagestyle|thispagestyle|fancy\w+|[ico](head|foot)|lhead|rhead|lfoot|rfoot|KOMAoptions?|(new|restore)geometry|geometry|onecolumn|twocolumn|begingroup|endgroup|(re)?newcommand|let|(add|set)tocontents|setcounter|counterwithin|counterwithout|(one|single|double)half?spacing|onehalfspacing|setstretch|selectlanguage)\*?$/
const WOERTLICH = /^(verbatim|Verbatim|lstlisting|minted|comment|filecontents)\*?$/
/** Im Text nie Teil des Gerüsts, auch wenn sie eine Datei einbinden. */
const INHALT = /^(figure|table|sidewaysfigure|sidewaystable|wrapfigure|wraptable|SCfigure|subfigure|longtable|tabular[xy]?|tikzpicture|equation|align|gather|itemize|enumerate|description)\*?$/
const DEFINITION = /^((re|provide)?new|renew|provide)command\*?$|^(DeclareRobustCommand|DeclareMathOperator|newenvironment|renewenvironment|NewDocumentCommand|RenewDocumentCommand)\*?$/
/** Dateien, die LaTeX selbst findet und die zum Aussehen gehören. */
const STILDATEI = /\.(cls|sty|bst|bbx|cbx|lbx|clo|def|ist|otf|ttf|cfg|lco)$/i

const ohneBefehle = (t: string) => t.replace(/\\[a-zA-Z]+\*?\s*|[{}]/g, ' ').replace(/~|\s+/g, ' ').trim()
const ordnerVon = (p: string) => p.slice(0, p.lastIndexOf('/') + 1)

/** `beispiel`: Statt der Titel stehen dort „Kapitel“ und „Abschnitt“. */
export function ableiten(texte: Projekttext[], andere: string[], gemerkt: string | null = null, auswahl: number[] | 'alle' = [], beispiel = false): Abgeleitet {
  if (!auswahl.length && !beispiel) return { ...ableiten(texte, andere, gemerkt, muster(ableiten(texte, andere, gemerkt, 'alle').kapitel), true), auswahl: [] }
  const kapitel: Kapitel[] = []
  const haupt = gemerkt && texte.some((t) => t.pfad === gemerkt) ? gemerkt : hauptdateiRaten(texte)
  if (!haupt) throw 'In diesem Ordner gibt es keine Datei mit \\documentclass.'
  const nachPfad = new Map(texte.map((t) => [t.pfad.toLowerCase(), t])), alle = new Map([...andere, ...texte.map((t) => t.pfad)].map((p) => [p.toLowerCase(), p]))
  const finden = (pfad: string, art: 'tex' | 'bib' | 'bild' | 'datei', datei: string, bildordner: string[] = []) => kandidaten({ pfad, von: 0, bis: 0, art }, haupt, datei, bildordner).map((k) => alle.get(k.toLowerCase())).find(Boolean)
  const gesamt = texte.filter((t) => /\.(tex|ltx|sty|cls)$/i.test(t.pfad)).map((t) => t.text).join('\n')
  const sprache: Sprache = /\b(n?german|deutsch)\b/.test(gesamt) ? 'de' : 'en', namen = NAMEN[sprache]
  const dateien: Record<string, string> = {}, hinweise = new Set<string>()

  // Eigene Befehle, hinter denen eine Überschrift steckt. Sie bleiben, nur ihr Text wird ersetzt.
  const koepfe = new Map<string, Kopf>(EBENEN.map((e) => [e, { ebene: e, zahl: 1, titel: 1 }]))
  for (const d of ueberschriftbefehle(gesamt)) if (!koepfe.has(d.name)) koepfe.set(d.name, d)

  /** Dateien, aus denen Text entfernt wurde, in der Reihenfolge des Dokuments. */
  const gekuerzte: string[] = []
  /** `form`: Deckblatt oder Erklärung, dort bleibt auch langer Text. `null` am Anfang, solange beides noch offen ist. */
  let nummer = 0, gezeigt = false
  const imVorspann = new Set<string>()
  const lage: { inhalt: boolean; gekuerzt: boolean; form: boolean | null; /** Unter einer Überschrift, die nicht gewählt ist. */ weg: boolean; anhang: boolean } = { inhalt: false, gekuerzt: false, form: null, weg: false, anhang: false }

  function koerper(t: string, datei: string, weg: string[]): string {
    let aus = '', i = 0
    const nimm = (bis: number) => { aus += t.slice(i, bis); i = bis }
    /** `weiter`: Danach folgt der Rest aus der Quelle. Eine Leerzeile dazwischen wäre für LaTeX ein neuer Absatz. */
    const zeile = (s: string, weiter = false) => { aus = `${aus.trimEnd()}\n${s}${weiter ? '' : '\n'}` }
    while (i < t.length) {
      const c = t[i]
      if (c === '%') {
        const ende = kommentarEnde(t, i), text = t.slice(i, ende)
        if (!lage.inhalt) aus += kommentarOk(text) ? text : /\S[^\n]*$/.test(aus.slice(aus.lastIndexOf('\n') + 1)) ? '%' : ''
        i = ende
        continue
      }
      if (c === '{' && lage.inhalt) {
        const a = argument(t, i)
        if (!a) { i++; continue }
        const kern = traegt(a.text) ? koerper(a.text, datei, weg) : ''
        if (kern.replace(/[{}\s]/g, '')) aus += `{${kern}}`
        i = a.bis
        continue
      }
      if (c !== '\\') {
        // Fließtext ohne Überschrift davor, etwa eine Einleitung in einer eigenen Datei.
        if (!lage.inhalt && !lage.form && /\p{L}/u.test(c) && !/\S$/.test(aus) && woerter(t.slice(i, i + 2000)) >= (lage.form === null ? 40 : 12)) {
          lage.inhalt = lage.gekuerzt = true
          // Hat das Dokument gar keine Überschrift, bliebe sonst nichts übrig.
          if (beispiel && !auswahl.length && !gezeigt) { gezeigt = true; zeile(`\\section{${namen.section}}`) }
          continue
        }
        if (!lage.inhalt) aus += c
        i++
        continue
      }
      const b = befehlAb(t, i)
      if (/^verb\*?$/.test(b.name)) {
        const ende = t.indexOf(t[b.bis], b.bis + 1)
        if (lage.inhalt) i = ende < 0 ? t.length : ende + 1
        else nimm(ende < 0 ? t.length : ende + 1)
        continue
      }
      const ebene = koepfe.get(b.name.replace('*', ''))
      if (ebene) {
        const args: Stueck[] = []
        for (let ab = option(t, b.bis)?.bis ?? b.bis; args.length < ebene.zahl;) { const x = argument(t, ab); if (!x) break; args.push(x); ab = x.bis }
        const a = args[ebene.titel - 1]
        if (!a) { i = b.bis; continue }
        const titel = ohneBefehle(a.text), form = FORMSACHE.test(titel), bleibt = form || UEBLICH.test(titel)
        lage.inhalt = !form
        lage.form = form
        lage.gekuerzt ||= !bleibt
        lage.weg = false
        if (!form) {
          const nr = kapitel.push({ titel, rang: RANG[ebene.ebene], ueblich: bleibt, anhang: lage.anhang }) - 1
          lage.weg = auswahl !== 'alle' && !auswahl.includes(nr)
          if (lage.weg) { i = args[args.length - 1].bis; continue }
        }
        // Das Muster zeigt zwei Ebenen, auch wenn das Projekt hier nur eine hat.
        const allein = beispiel && !form && auswahl.length === 1 ? { part: 'chapter', chapter: 'section', addchap: 'section', section: 'subsection', addsec: 'subsection' }[ebene.ebene] : undefined
        // Weitere Argumente sind meist Labels, sie müssen verschieden bleiben.
        const werte = args.map((x, n) => (n === ebene.titel - 1 ? (beispiel && !form ? namen[ebene.ebene] : echterTitel(x.text) || titel) : !x.text.trim() || form ? x.text : `kapitel-${++nummer}`))
        zeile(`\n\\${b.name}${werte.map((w) => `{${w}}`).join('')}${form ? '' : '\n'}${allein ? `\n\\${allein}{${namen[allein]}}\n` : ''}`, form)
        i = args[args.length - 1].bis
        continue
      }
      if (b.name === 'begin') {
        const a = argument(t, b.bis), name = a?.text.trim() ?? ''
        const ende = a ? umgebungsende(t, a.bis, name) : null
        if (!a || !ende) { if (!lage.inhalt) nimm(b.bis); else i = b.bis; continue }
        const innen = t.slice(a.bis, ende.von)
        if (WOERTLICH.test(name)) { if (lage.inhalt || name === 'comment') i = ende.bis; else nimm(ende.bis); continue }
        if (/^(abstract|zusammenfassung|kurzfassung)$/i.test(name)) { zeile(`\\begin{${name}}\n  ${namen.text}\n\\end{${name}}`); i = ende.bis; continue }
        const titelseite = name === 'titlepage'
        if (lage.inhalt && !titelseite && (INHALT.test(name) || !traegt(innen))) { i = ende.bis; continue }
        const vorher = lage.inhalt
        if (titelseite) { lage.inhalt = false; lage.form = true }
        const kern = koerper(innen, datei, weg)
        // Nichts darin ist gewählt, dann fällt auch die Hülle weg.
        if (!vorher || titelseite || kern.replace(/[{}\s]/g, '')) aus += t.slice(i, a.bis) + kern + t.slice(ende.von, ende.bis)
        if (titelseite) { lage.inhalt = vorher; lage.form = false }
        i = ende.bis
        continue
      }
      if (/^(input|include|subfile|import|subimport)\*?$/.test(b.name)) {
        const a = argument(t, b.bis) ?? ohneKlammern(t, b.bis)
        if (!a) { i = b.bis; continue }
        const zwei = /import/.test(b.name) ? argument(t, a.bis) : null, bis = (zwei ?? a).bis
        const ziel = (zwei ? `${a.text}/${zwei.text}` : a.text).trim(), pfad = finden(ziel, 'tex', datei), quelle = pfad && nachPfad.get(pfad.toLowerCase())
        if (!pfad || !quelle || weg.includes(pfad)) {
          if (!lage.inhalt) { nimm(bis); hinweise.add(`„${ziel}“ wird eingebunden, liegt aber nicht im Projekt.`) } else i = bis
          continue
        }
        // Mitten im Text eingebunden und ohne Überschrift, etwa eine Zeichnung.
        if (lage.inhalt && !traegt(quelle.text)) { i = bis; continue }
        const vorher = { ...lage }
        lage.gekuerzt = false
        const text = datei_(quelle.text, pfad, [...weg, pfad]), gekuerzt = lage.gekuerzt
        // Nach der Datei geht es weiter wie davor, außer mitten im Text.
        lage.inhalt = vorher.inhalt
        lage.form = vorher.form
        lage.weg = vorher.weg
        lage.gekuerzt = vorher.gekuerzt || gekuerzt
        i = bis
        // Nur noch Kommentare: Das Kapitel ist nicht gewählt.
        if (!text.replace(/^\s*%.*$/gm, '').trim()) continue
        if (gekuerzt && !gekuerzte.includes(pfad)) gekuerzte.push(pfad)
        dateien[pfad] = text
        // Zuerst der ganze Pfad, aufraeumen setzt am Ende den neuen ein.
        zeile(`\\${zwei ? 'input' : b.name}{${pfad.replace(/\.tex$/i, '')}}`, !lage.inhalt)
        continue
      }
      if (b.name === 'maketitle') { zeile('\\maketitle'); lage.inhalt = true; i = b.bis; continue }
      if (ENDE.test(b.name.replace('*', '')) || (lage.inhalt && FORM.test(b.name))) {
        if (lage.weg && b.name === 'thispagestyle') { i = schwanz(t, b.bis); continue }
        lage.anhang ||= b.name === 'appendix'
        const mitten = lage.inhalt, bis = b.name === 'let' ? /^(\s*\\[a-zA-Z@]+\s*=?\s*(\\[a-zA-Z@]+|.))?/.exec(t.slice(b.bis))![0].length + b.bis : schwanz(t, b.bis, DEFINITION.test(b.name))
        if (mitten) zeile(`\n${t.slice(i, bis)}`)
        else aus += t.slice(i, bis)
        if (ENDE.test(b.name.replace('*', ''))) lage.inhalt = lage.form = lage.weg = false
        i = bis
        continue
      }
      if (lage.inhalt) { i = b.bis; continue }
      if (DEFINITION.test(b.name)) { nimm(schwanz(t, b.bis, true)); continue }
      if (/^(addcontentsline|markboth|markright)$/.test(b.name)) {
        const bis = schwanz(t, b.bis), teile = t.slice(i, bis), letzte = teile.lastIndexOf('{'), titel = ohneBefehle(teile.slice(letzte))
        aus += FORMSACHE.test(titel) || UEBLICH.test(titel) || !titel ? teile : `${teile.slice(0, letzte)}{${namen.chapter}}`
        i = bis
        continue
      }
      // Eine Erklärung hinter einem unbekannten Befehl oder nur in fetter Schrift.
      const kopf = argument(t, b.bis)
      if (kopf && kopf.text.length < 80 && FORMSACHE.test(ohneBefehle(kopf.text))) lage.form = true
      nimm(b.bis)
    }
    return aus
  }
  /** Steckt darin etwas, das zum Gerüst gehört? */
  function traegt(t: string) {
    for (const m of t.matchAll(/\\([a-zA-Z]+)/g)) {
      if (koepfe.has(m[1]) || m[1] === 'maketitle' || (m[1] !== 'end' && ENDE.test(m[1]))) return true
      if (/^(input|include|subfile|import)$/.test(m[1])) return true
    }
    return false
  }
  /** Vorspann, auch in eigenen Dateien: bleibt, nur ohne gesammelte Abkürzungen und lange Kommentare. */
  function vorspann(t: string, datei: string, weg: string[]): string {
    let aus = '', i = 0
    while (i < t.length) {
      if (t[i] === '%') {
        const ende = kommentarEnde(t, i), text = t.slice(i, ende)
        aus += kommentarOk(text) ? text : /\S[^\n]*$/.test(aus.slice(aus.lastIndexOf('\n') + 1)) ? '%' : ''
        i = ende
        continue
      }
      if (t[i] !== '\\') { aus += t[i++]; continue }
      const b = befehlAb(t, i)
      if (/^(newacronym|newglossaryentry|longnewglossaryentry|DeclareAcronym|includeonly|externaldocument)$/.test(b.name)) { i = schwanz(t, b.bis, true); continue }
      if (/^(input|include|subfile)$/.test(b.name)) {
        const a = argument(t, b.bis), pfad = a && finden(a.text.trim(), 'tex', datei), quelle = pfad && nachPfad.get(pfad.toLowerCase())
        if (a && pfad && quelle && !weg.includes(pfad)) { imVorspann.add(pfad); dateien[pfad] = vorspann(quelle.text, pfad, [...weg, pfad]) }
      }
      aus += t.slice(i, b.bis)
      i = b.bis
    }
    return aus
  }
  function datei_(t: string, datei: string, weg: string[]): string {
    const anfang = /^[^%\n]*\\begin\s*\{document\}/m.exec(t)
    if (!anfang) return glatt(koerper(t, datei, weg))
    const ab = anfang.index + anfang[0].length, schluss = t.lastIndexOf('\\end{document}')
    return `${glatt(vorspann(t.slice(0, ab), datei, weg))}\n${glatt(koerper(t.slice(ab, schluss < ab ? t.length : schluss), datei, weg)).trim()}\n\n\\end{document}\n`
  }

  dateien[haupt] = datei_(nachPfad.get(haupt.toLowerCase())!.text, haupt, [haupt])
  for (const t of texte) if (STILDATEI.test(t.pfad)) dateien[t.pfad] = t.text

  // Aufräumen: main.tex oben, daneben kapitel/, bilder/ und literatur.bib. Alle Pfade im Text ziehen mit um.
  const vorne = ordnerVon(haupt), kurz = (p: string) => (p.startsWith(vorne) ? p.slice(vorne.length) : p)
  const orte = new Map<string, string>([[haupt, 'main.tex']]), belegt = new Set(['main.tex', 'literatur.bib'])
  const platz = (alt: string, wunsch: string) => {
    const da = orte.get(alt)
    if (da) return da
    let neu = wunsch
    for (let n = 2; belegt.has(neu.toLowerCase()); n++) neu = wunsch.replace(/(\.\w+)?$/, (e) => `-${n}${e}`)
    belegt.add(neu.toLowerCase())
    orte.set(alt, neu)
    return neu
  }
  const name = (p: string) => p.slice(p.lastIndexOf('/') + 1)
  gekuerzte.forEach((p, i) => platz(p, `kapitel/kapitel-${String(i + 1).padStart(2, '0')}.tex`))
  for (const p of Object.keys(dateien)) platz(p, kurz(p).includes('/') && !imVorspann.has(p) && !STILDATEI.test(p) ? `kapitel/${name(p)}` : kurz(p))

  const beilagen: Record<string, string> = {}, neu: Record<string, string> = {}
  for (const p of andere) if (STILDATEI.test(p)) beilagen[platz(p, kurz(p))] = p
  const bildordner = [...Object.values(dateien).join('\n').matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\}\s*)+)\}/g)].flatMap((m) => [...m[1].matchAll(/\{([^{}]*)\}/g)].map((o) => o[1].replace(/\/$/, '')))
  let literatur = false
  for (const [pfad, text] of Object.entries(dateien)) {
    const t = text.split('\n').map((z) => pfadeInZeile(z).reduceRight((aus, f) => {
      if (f.art === 'bib') { literatur = true; return aus }
      const ziel = finden(f.pfad, f.art, pfad, bildordner)
      if (!ziel) return aus
      if (/\.bib$/i.test(ziel)) return aus
      const ort = ziel in dateien ? orte.get(ziel)! : platz(ziel, /\.(png|jpe?g|pdf|svg|eps)$/i.test(ziel) ? `bilder/${name(ziel).replace(/\s+/g, '-')}` : kurz(ziel))
      if (!(ziel in dateien)) beilagen[ort] = ziel
      const endung = /\.\w+$/.exec(ziel)?.[0] ?? '', ohne = endung && !f.pfad.toLowerCase().endsWith(endung.toLowerCase())
      return aus.slice(0, f.von) + (ohne ? ort.slice(0, -endung.length) : ort) + aus.slice(f.bis)
    }, z)).join('\n')
    neu[orte.get(pfad)!] = eineLiteratur(t)
      .replace(/^[ \t]*%\s*!TEX\s+root.*\n?/gim, '')
      .replace(/(\\graphicspath\s*)\{(?:\s*\{[^{}]*\}\s*)+\}/g, '$1{{bilder/}}')
      // Eigene Stildateien liegen jetzt neben der main.tex.
      .replace(/(\\(?:usepackage|RequirePackage|documentclass|LoadClass|bibliographystyle)\s*(?:\[[^\]]*\]\s*)?\{)([^{}]*)\}/g, (_, davor: string, wert: string) => `${davor}${vorne ? wert.split(',').map((w) => (w.trim().startsWith(vorne) ? w.trim().slice(vorne.length) : w)).join(',') : wert}}`)
  }
  if (literatur) neu['literatur.bib'] = QUELLE
  return { haupt: 'main.tex', dateien: ersetzen(neu, 'main.tex', sprache), beilagen, hinweise: [...hinweise], kapitel, auswahl: auswahl === 'alle' ? kapitel.map((_, i) => i) : auswahl }
}

const woerter = (t: string) => (t.split(/\n[ \t]*\n|\\(?:begin|end|item|\\)/)[0].replace(/\\[a-zA-Z]+\*?/g, ' ').match(/\p{L}{2,}/gu) ?? []).length

/** Alle Quellen heißen danach literatur.bib. Ihre Namen nennen oft Personen. */
function eineLiteratur(t: string) {
  let schon = false
  return t.replace(/^([ \t]*)\\addbibresource\s*(\[[^\]]*\])?\{[^{}]*\}[ \t]*(\n?)/gm, (_, vor: string, o: string | undefined, ende: string) => {
    if (schon) return ''
    schon = true
    return `${vor}\\addbibresource${o ?? ''}{literatur.bib}${ende}`
  }).replace(/\\bibliography\s*\{[^{}]*\}/g, '\\bibliography{literatur}')
}

const glatt = (t: string) => t.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')

/** `\input datei` ohne Klammern. */
function ohneKlammern(t: string, i: number) {
  const m = /^\s+([^\s{}\\%]+)/.exec(t.slice(i, i + 300))
  return m && { text: m[1], von: i, bis: i + m[0].length }
}

function umgebungsende(t: string, ab: number, name: string) {
  const genau = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), woertlich = WOERTLICH.test(name)
  let tiefe = 1
  for (const m of t.slice(ab).matchAll(new RegExp(`\\\\(begin|end)\\s*\\{${genau}\\}`, 'g'))) {
    if (m[1] === 'begin') { if (!woertlich) tiefe++ } else if (!--tiefe) return { von: ab + m.index, bis: ab + m.index + m[0].length }
  }
  return null
}
