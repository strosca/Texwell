// Macht aus Angaben fertige LaTeX-Dateien. Nur was angegeben ist, steht auch darin.
// Reine Funktionen, ohne Oberfläche.
import type { Angaben } from './angaben'
import { PRIVAT } from '../privat/finden'
import { kapitel as probekapitel, QUELLE } from './probe'

export type Dateien = Record<string, string>

const z = (n: unknown) => String(Math.round(Number(n) * 1000) / 1000)
const schriftgroesse = (pt: unknown) => `\\fontsize{${z(pt)}pt}{${z(Number(pt) * 1.2)}pt}\\selectfont`
/** Text für das Dokument. Befehle bleiben, lose Sonderzeichen nicht. */
export function setzbar(t: unknown): string {
  const s = String(t ?? '').replace(/\\?[&%#_]/g, (m) => (m[0] === '\\' ? m : `\\${m}`)).replace(/\\+$/, '')
  let tiefe = 0
  const heil = [...s].every((c, i) => s[i - 1] === '\\' || (tiefe += c === '{' ? 1 : c === '}' ? -1 : 0) >= 0) && !tiefe
  return heil ? s : s.replace(/[{}]/g, '')
}
/** 1,5 heißt wie bei \onehalfspacing: anderthalb Schriftgrößen von Zeile zu Zeile. */
export const dehnung = (a: number) => (a <= 1 ? a : a <= 1.5 ? 1 + (a - 1) * 0.5 : a <= 2 ? 1.25 + (a - 1.5) * (0.4167 / 0.5) : a / 1.2)

const SCHRIFT: Record<string, string> = {
  latinmodern: '\\usepackage{lmodern}', times: '\\usepackage{newtxtext, newtxmath}', palatino: '\\usepackage{newpxtext, newpxmath}', charter: '\\usepackage{XCharter}',
  libertinus: '\\usepackage{libertinus}', garamond: '\\usepackage{ebgaramond}', arial: '\\usepackage[scaled=0.95]{helvet}\n\\renewcommand{\\familydefault}{\\sfdefault}',
  sourcesans: '\\usepackage[default]{sourcesanspro}', fira: '\\usepackage[sfdefault]{FiraSans}',
}
const LITERATUR: Record<string, string> = { autorjahr: 'authoryear', nummern: 'numeric', kuerzel: 'alphabetic', apa: 'apa', ieee: 'ieee', fussnoten: 'verbose-ibid' }

const gibt = (a: Angaben, ...ids: string[]) => ids.some((id) => a[id] !== undefined)
export const mitKapiteln = (a: Angaben) => a.art === 'bericht' || a.art === 'buch'
const mitLiteratur = (a: Angaben) => a.literatur !== undefined && a.literatur !== 'keine'

function klasse(a: Angaben): string {
  const optionen = [`paper=${a.papier ?? 'a4'}${a.quer ? ', paper=landscape' : ''}`]
  if (gibt(a, 'groesse')) optionen.push(`fontsize=${z(a.groesse)}pt`)
  if (a.zweiseitig) optionen.push('twoside=true')
  else if (a.art === 'buch') optionen.push('twoside=false')
  if (a.zweispaltig) optionen.push('twocolumn=true')
  if (gibt(a, 'nummernTiefe')) optionen.push('numbers=noenddot')
  if (a.titelArt) optionen.push(`titlepage=${a.titelArt === 'seite'}`)
  if (a.inhalt && mitLiteratur(a)) optionen.push('bibliography=totoc')
  if (a.inhalt && gibt(a, 'abbildungen', 'tabellen')) optionen.push('listof=totoc')
  return `\\documentclass[${optionen.join(', ')}]{${{ bericht: 'scrreprt', buch: 'scrbook' }[String(a.art)] ?? 'scrartcl'}}`
}

/** `{Seite}` und die anderen Platzhalter als Befehle. */
function leiste(t: unknown): string {
  const werte: Record<string, string> = { Seite: '\\pagemark', Seiten: '\\pageref*{LastPage}', Kapitel: '\\leftmark', Abschnitt: '\\rightmark', Titel: '\\titel', Autor: '\\verfasser', Datum: '\\datum' }
  return String(t ?? '').split(/(\{\w+\})/).map((s) => { const w = /^\{(\w+)\}$/.exec(s); return w && werte[w[1]] ? `{${werte[w[1]]}}` : setzbar(s) }).join('')
}

function vorspann(a: Angaben): string {
  const teile: string[] = []
  const teil = (name: string, ...zeilen: (string | false | 0 | undefined)[]) => { const da = zeilen.filter(Boolean); if (da.length) teile.push(`% ${name}\n${da.join('\n')}`) }
  const deutsch = a.sprache !== 'englisch', kapitel = mitKapiteln(a)

  teil('Sprache und Schrift', '\\usepackage[T1]{fontenc}', `\\usepackage[${deutsch ? 'ngerman' : 'english'}]{babel}`,
    (a.mathe || a.schrift === 'times' || a.schrift === 'palatino') && `\\usepackage{amsmath}`, a.mathe && `\\usepackage{mathtools}`,
    SCHRIFT[String(a.schrift)] ?? SCHRIFT.latinmodern,
    // Die Matheschriften von Times, Palatino und Libertinus bringen diese Zeichen schon mit.
    a.mathe && !['times', 'palatino', 'libertinus'].includes(String(a.schrift)) && '\\usepackage{amssymb}', '\\usepackage{microtype}')

  const rand = (id: string, name: string, einheit = 'cm') => gibt(a, id) && `${name}=${z(a[id])}${einheit}`
  const raender = [rand('randOben', 'top'), rand('randUnten', 'bottom'), rand('randLinks', 'inner'), rand('randRechts', 'outer'), rand('bindung', 'bindingoffset', 'mm'), rand('kopfAbstand', 'headsep'), rand('fussAbstand', 'footskip')].filter(Boolean)
  teil('Seitenränder', raender.length > 0 && `\\usepackage[${raender.join(', ')}]{geometry}`)

  const farben = [['textfarbe', 'text'], ['ueberFarbe', 'ueberschrift'], ['linkFarbe', 'verweis']].filter(([id]) => gibt(a, id))
  teil('Farben', (farben.length > 0 || a.code) && '\\usepackage{xcolor}', ...farben.map(([id, name]) => `\\definecolor{${name}}{HTML}{${String(a[id]).slice(1).toUpperCase()}}`), gibt(a, 'textfarbe') && '\\color{text}')

  teil('Absätze',
    gibt(a, 'zeilenabstand') && `\\usepackage{setspace}\n\\setstretch{${z(dehnung(Number(a.zeilenabstand)))}}`,
    gibt(a, 'absatzAbstand') && `\\setlength{\\parskip}{${z(a.absatzAbstand)}pt plus 1pt}${gibt(a, 'einzug') ? '' : '\n\\setlength{\\parindent}{0pt}'}`,
    gibt(a, 'einzug') && `\\setlength{\\parindent}{${z(a.einzug)}cm}`,
    a.ausrichtung === 'links' && `\\AtBeginDocument{\\raggedright${gibt(a, 'einzug') ? `\\setlength{\\parindent}{${z(a.einzug)}cm}` : ''}}`,
    a.ohneTrennung && '\\hyphenpenalty=10000\n\\exhyphenpenalty=10000\n\\emergencystretch=3em')

  const alle = [a.ueberSchrift === 'text' ? '\\normalfont' : a.ueberSchrift === 'serifenlos' ? '\\normalfont\\sffamily' : '', { fett: '\\bfseries', normal: '\\mdseries', kapitaelchen: '\\mdseries\\scshape' }[String(a.ueberSchnitt)] ?? (a.ueberSchrift ? '\\bfseries' : ''), a.ueberFarbe ? '\\color{ueberschrift}' : ''].join('')
  const ebenen = [['chapter', 'Kapitel'], ['section', 'Abschnitt'], ['subsection', 'Unter'], ['subsubsection', 'UnterUnter']].filter(([e]) => kapitel || e !== 'chapter')
  const abstaende = ebenen.flatMap(([ebene, id]) => {
    const w = [gibt(a, `vor${id}`) && `beforeskip=${z(a[`vor${id}`])}pt`, gibt(a, `nach${id}`) && `afterskip=${z(a[`nach${id}`])}pt`].filter(Boolean)
    return w.length ? [`\\RedeclareSectionCommand[afterindent=false, ${w.join(', ')}]{${ebene}}`] : []
  })
  const tiefe = (id: string) => Number(a[id]) - (kapitel ? 1 : 0)
  teil('Überschriften', alle && `\\addtokomafont{disposition}{${alle}}`,
    ...ebenen.map(([ebene, id]) => gibt(a, `groesse${id}`) && `\\setkomafont{${ebene}}{${schriftgroesse(a[`groesse${id}`])}}`), ...abstaende,
    a.ueberAusrichtung === 'mitte' && '\\renewcommand*{\\raggedsection}{\\centering}', gibt(a, 'nummernTiefe') && `\\setcounter{secnumdepth}{${tiefe('nummernTiefe')}}`,
    gibt(a, 'inhaltTiefe') && `\\setcounter{tocdepth}{${tiefe('inhaltTiefe')}}`)

  if (gibt(a, 'kopfLinks', 'kopfMitte', 'kopfRechts', 'fussLinks', 'fussMitte', 'fussRechts', 'kopfLinie', 'fussLinie', 'kopfGroesse')) {
    const orte = [['kopfLinks', 'ihead'], ['kopfMitte', 'chead'], ['kopfRechts', 'ohead'], ['fussLinks', 'ifoot'], ['fussMitte', 'cfoot'], ['fussRechts', 'ofoot']]
    const eigene = orte.some(([id]) => gibt(a, id))
    teil('Kopf- und Fußzeile', `\\usepackage[${[a.kopfLinie && 'headsepline', a.fussLinie && 'footsepline'].filter(Boolean).join(', ')}]{scrlayer-scrpage}`.replace('[]', ''),
      orte.some(([id]) => String(a[id] ?? '').includes('{Seiten}')) && '\\usepackage{lastpage}', eigene && '\\clearpairofpagestyles',
      eigene && `\\automark[${kapitel ? 'section]{chapter' : 'subsection]{section'}}`,
      // Mit Stern auch auf Seiten, auf denen ein Kapitel beginnt. Dort steht sonst nur die Fußzeile.
      ...orte.map(([id, befehl]) => gibt(a, id) && `\\${befehl}${id.startsWith('fuss') ? '*' : ''}{${leiste(a[id])}}`),
      eigene && '\\pagestyle{scrheadings}', gibt(a, 'kopfGroesse') && `\\setkomafont{pageheadfoot}{\\normalfont${schriftgroesse(a.kopfGroesse)}}\n\\setkomafont{pagenumber}{}`)
  }

  teil('Bilder, Tabellen, Fußnoten', '\\usepackage{graphicx}', a.schoeneTabellen && '\\usepackage{booktabs, tabularx}',
    gibt(a, 'bildtextGroesse') && `\\setkomafont{caption}{${schriftgroesse(a.bildtextGroesse)}}`, a.bildtextFett && '\\setkomafont{captionlabel}{\\bfseries}',
    a.bildtextKurz && (deutsch ? '\\renewcaptionname{ngerman}{\\figurename}{Abb.}\n\\renewcaptionname{ngerman}{\\tablename}{Tab.}' : '\\renewcaptionname{english}{\\figurename}{Fig.}\n\\renewcaptionname{english}{\\tablename}{Tab.}'),
    a.listenEng && '\\usepackage{enumitem}\n\\setlist{nosep}', gibt(a, 'fussnotenGroesse') && `\\setkomafont{footnote}{${schriftgroesse(a.fussnotenGroesse)}}`,
    a.fussnotenDurch && kapitel && '\\counterwithout{footnote}{chapter}')

  teil('Einheiten und Programmcode', a.einheiten && `\\usepackage{siunitx}${deutsch ? '\n\\sisetup{locale=DE}' : ''}`,
    a.code && `\\usepackage{listings}\n\\lstset{basicstyle=\\ttfamily\\small, frame=single, rulecolor=\\color{gray}, numbers=left, numberstyle=\\tiny\\color{gray}, breaklines=true, columns=fullflexible, keepspaces=true,\n  literate={ä}{{\\"a}}1 {ö}{{\\"o}}1 {ü}{{\\"u}}1 {Ä}{{\\"A}}1 {Ö}{{\\"O}}1 {Ü}{{\\"U}}1 {ß}{{\\ss}}1}`)

  teil('Literatur', mitLiteratur(a) && `\\usepackage{csquotes}\n\\usepackage[backend=biber, style=${LITERATUR[String(a.literatur)]}]{biblatex}\n\\addbibresource{literatur.bib}`)
  if (gibt(a, 'zusatz')) teile.push(`% Eigene Zeilen\n${String(a.zusatz).trim()}`)
  teil('Verweise zum Anklicken', gibt(a, 'linkFarbe') ? '\\usepackage[colorlinks, allcolors=verweis]{hyperref}' : '\\usepackage[hidelinks]{hyperref}')
  return `% Aussehen des Dokuments, angelegt mit Texwell\n\n${teile.join('\n\n')}\n`
}

const VORGABEN: Record<string, string> = { titel: 'Titel der Arbeit', verfasser: 'Vorname Nachname', datum: '\\today' }
/** Angaben zur Arbeit stehen oben in main.tex, damit man sie leicht findet. */
function titelangaben(a: Angaben): string {
  const braucht = (p: string) => ['kopfLinks', 'kopfMitte', 'kopfRechts', 'fussLinks', 'fussMitte', 'fussRechts'].some((id) => String(a[id] ?? '').includes(p))
  const mit = a.titelArt === 'seite' || a.titelArt === 'oben'
  const zeile = (name: string, id: string, noetig: boolean) => (gibt(a, id) || noetig ? [`\\newcommand{\\${name}}{${gibt(a, id) ? setzbar(a[id]) : VORGABEN[name]}}`] : [])
  const zeilen = [...zeile('titel', 'titel', mit || braucht('{Titel}')), ...zeile('untertitel', 'untertitel', false), ...zeile('verfasser', 'autor', mit || braucht('{Autor}')), ...zeile('datum', 'datum', mit || braucht('{Datum}')),
    ...(a.titelArt === 'seite' ? [...zeile('arbeitsart', 'arbeitsart', false), ...zeile('hochschule', 'hochschule', false), ...zeile('fachbereich', 'fachbereich', false), ...zeile('matrikel', 'matrikel', false), ...zeile('betreuung', 'betreuer', false)] : [])]
  return zeilen.length ? `% Angaben zur Arbeit\n${zeilen.join('\n')}\n\n` : ''
}

function titelseite(a: Angaben): string {
  const deutsch = a.sprache !== 'englisch', da = (id: string, t: string) => (gibt(a, id) ? [t] : [])
  return ['\\begin{titlepage}', '  \\centering', ...da('hochschule', '  {\\large \\hochschule\\par}'), ...da('fachbereich', '  {\\large \\fachbereich\\par}'), '  \\vspace*{3cm}', ...da('arbeitsart', '  {\\Large \\arbeitsart\\par}\n  \\vspace{1cm}'),
    '  {\\usekomafont{disposition}\\Huge \\titel\\par}', ...da('untertitel', '  \\vspace{0.5cm}\n  {\\Large \\untertitel\\par}'), '  \\vspace{2cm}', '  {\\Large \\verfasser\\par}', ...da('matrikel', `  \\vspace{0.3cm}\n  ${deutsch ? 'Matrikelnummer' : 'Student ID'} \\matrikel\\par`),
    '  \\vfill', ...da('betreuer', `  ${deutsch ? 'Betreuung' : 'Supervisor'}: \\betreuung\\par\n  \\vspace{0.5cm}`), '  \\datum\\par', '\\end{titlepage}', ''].join('\n')
}

/** Alle Dateien eines Projekts mit diesem Layout. `probe`: mit Beispieltext für die Vorschau. */
export function dateien(a: Angaben, probe = false): Dateien {
  const kapitel = mitKapiteln(a), deutsch = a.sprache !== 'englisch', einleitung = deutsch ? 'Einleitung' : 'Introduction'
  const aus: Dateien = { 'layout.tex': vorspann(a) }
  const vorn: string[] = [], verzeichnisse = [a.inhalt && '\\tableofcontents', a.abbildungen && '\\listoffigures', a.tabellen && '\\listoftables'].filter(Boolean)
  if (a.titelArt === 'seite') { aus['titelseite.tex'] = titelseite(a); vorn.push('\\input{titelseite}') }
  if (a.titelArt === 'oben') vorn.push(`\\title{\\titel}${gibt(a, 'untertitel') ? '\n\\subtitle{\\untertitel}' : ''}\n\\author{\\verfasser}\n\\date{\\datum}\n\\maketitle`)
  if (verzeichnisse.length) {
    const trennen = kapitel || a.titelArt === 'seite' ? '\n\\clearpage' : ''
    vorn.push(a.roemisch ? `\\pagenumbering{roman}\n${verzeichnisse.join('\n')}\n\\clearpage\n\\pagenumbering{arabic}` : verzeichnisse.join('\n') + trennen)
  }
  let inhalt: string
  if (probe) inhalt = probekapitel(a, kapitel, mitLiteratur(a))
  else if (kapitel) {
    aus['kapitel/01_einleitung.tex'] = `\\chapter{${einleitung}}\n\\label{ch:einleitung}\n\n${deutsch ? 'Hier beginnt dein Text.' : 'Your text starts here.'}\n`
    inhalt = '\\input{kapitel/01_einleitung}'
  } else inhalt = `\\section{${einleitung}}\n\n${deutsch ? 'Hier beginnt dein Text.' : 'Your text starts here.'}`
  if (mitLiteratur(a)) {
    aus['literatur.bib'] = QUELLE
    inhalt += '\n\n\\printbibliography'
  }
  aus['main.tex'] = `${klasse(a)}\n${PRIVAT}\n\n\\input{layout}\n\n${titelangaben(a)}\\begin{document}\n\n${[...vorn, inhalt].join('\n\n')}\n\n\\end{document}\n`
  return aus
}
