// Eigene Regeln für Deutsch: Kommas, „das“ und „dass“, Einzahl und Mehrzahl. LTeX+ übersieht davon vieles.
// Lieber einen Fehler auslassen als einen falschen melden: Jede Regel passt nur auf eindeutige Sätze.

export type Eigener = { von: number; bis: number; regel: string; meldung: string; neu: string }

/** Steht im ebenen Text für ein Ende: Überschrift, Absatz, abgesetzte Formel. */
const ENDE = '¶'
const gleichLang = (t: string, mit = ' ') => t.replace(/[^\n]/g, mit)

const UMHUELLEND = 'emph|textbf|textit|textsl|textrm|textsf|textmd|textup|underline|enquote|private|mbox|textnormal'
const ALS_WORT = 'ref|cref|Cref|autoref|eqref|pageref|nameref|vref|SI|SIrange|SIlist|si|qty|qtyrange|qtylist|unit|num|numrange|numlist|ang|ce|texttt|path|url|ac|acs|acl|acrshort|acrlong|acrfull|gls|Gls|glspl|foreignlanguage|textsubscript|textsuperscript|verb'
const WEG = 'cite\\w*|parencite|textcite|footcite|autocite|label|index|footnote|todo|hspace|vspace|textcolor'
const ARG = '(?:\\s*\\[[^\\]]*\\])*(?:\\s*\\{(?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*\\})'

/** Der Text ohne LaTeX. Jede Stelle bleibt, wo sie war. Formeln und Verweise zählen als ein Wort. */
export function ebnen(text: string): string {
  const wort = (t: string) => 'X' + gleichLang(t.slice(1))
  const anfang = /\\begin\s*\{document\}/.exec(text)
  let t = anfang ? gleichLang(text.slice(0, anfang.index)) + text.slice(anfang.index) : text
  t = t.replace(/(^|[^\\])(%.*)/gm, (_, a: string, k: string) => a + gleichLang(k))
  t = t.replace(/\\begin\s*\{(equation|align|gather|multline|eqnarray|figure|table|tabular\w*|lstlisting|verbatim|tikzpicture|axis|algorithm\w*|thebibliography|titlepage|comment|minted|dmath|math|displaymath)(\*?)\}[\s\S]*?\\end\s*\{\1\2\}/g, (m) => ENDE + gleichLang(m.slice(1)))
  t = t.replace(/\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g, (m) => ENDE + gleichLang(m.slice(1)))
  t = t.replace(/\$(?:\\.|[^$\\])*\$|\\\((?:[\s\S]*?)\\\)/g, wort)
  t = t.replace(new RegExp(`\\\\(?:${WEG})\\*?${ARG}+`, 'g'), (m) => gleichLang(m))
  t = t.replace(new RegExp(`\\\\(?:${ALS_WORT})\\*?${ARG}+`, 'g'), wort)
  // Von innen nach außen, damit auch Geschachteltes eben wird.
  for (let n = 0; n < 4; n++) t = t.replace(new RegExp(`\\\\(?:${UMHUELLEND})\\s*\\{([^{}]*)\\}`, 'g'), (m, innen: string) => gleichLang(m.slice(0, -innen.length - 1)) + innen + ' ')
  t = t.replace(/\\\\/g, ENDE + ' ')
  t = t.replace(/\\[,;:!\s]|~/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\\[%&#_]/g, 'X ')
  t = t.replace(/\\[a-zA-Z@]+\*?(\s*\[[^\]\n]*\])?|[{}]/g, (m) => ENDE + gleichLang(m.slice(1)))
  return t.replace(/\n[ \t]*\n/g, (m) => ENDE + m.slice(1))
}

const KURZ = /(?<![\p{L}])(ca|bzw|vgl|abb|tab|gl|kap|ggf|evtl|usw|etc|nr|dr|prof|ing|bd|inkl|max|min|sog|\p{L}|\d+)$/iu
/** Die Sätze im ebenen Text, mit ihrem Schlusszeichen. */
export function saetze(eben: string): { ab: number; text: string }[] {
  const liste: { ab: number; text: string }[] = []
  let ab = 0
  for (const m of eben.matchAll(/[.!?:¶]/g)) {
    if (m[0] === '.' && (KURZ.test(eben.slice(Math.max(0, m.index - 12), m.index)) || !/^["“«)]?\s+["„»(]?[\p{Lu}\d¶\\]|^\s*$/u.test(eben.slice(m.index + 1, m.index + 40)))) continue
    const roh = eben.slice(ab, m.index + 1), vorn = /^\s*/.exec(roh)![0].length
    if (roh.trim().length > 8) liste.push({ ab: ab + vorn, text: roh.slice(vorn) })
    ab = m.index + 1
  }
  const rest = eben.slice(ab), vorn = /^\s*/.exec(rest)![0].length
  if (rest.trim().length > 8) liste.push({ ab: ab + vorn, text: rest.slice(vorn) })
  return liste
}

const EINZAHL = 'ist|war|wird|wurde|hat|hatte|kann|konnte|muss|musste|soll|sollte|darf|zeigt|zeigte|liegt|lag|steigt|sinkt|fällt|ergibt|ergab|beträgt|betrug|folgt|stimmt|bestätigt|weicht|hängt|bleibt|enthält|dient|besteht|bestand|entspricht|deutet|führt|erfolgt|trifft|funktioniert|benötigt|verhindert|ermöglicht|erreicht|beginnt|endet|gilt|wirkt|bildet|liefert'
const MEHRZAHL = 'sind|waren|werden|wurden|haben|hatten|können|konnten|müssen|mussten|sollen|sollten|dürfen|zeigen|zeigten|liegen|lagen|steigen|sinken|fallen|ergeben|ergaben|betragen|betrugen|folgen|stimmen|bestätigen|weichen|hängen|bleiben|enthalten|dienen|bestehen|bestanden|entsprechen|deuten|führen|erfolgen|treffen|funktionieren|benötigen|verhindern|ermöglichen|erreichen|beginnen|enden|gelten|wirken|bilden|liefern'
/** Zu jeder Einzahl die Mehrzahl, in derselben Reihenfolge. */
const PAARE = new Map(EINZAHL.split('|').map((e, i) => [e, MEHRZAHL.split('|')[i]]))
const ZURUECK = new Map([...PAARE].map(([e, m]) => [m, e]))
const FINIT = `(?:${EINZAHL}|${MEHRZAHL}|lässt|lassen|ließ|ließen|sei|wäre|wären|habe|hätte|hätten|würde|würden|geht|gehen|ging|macht|machen|gibt|gab)`
/** So endet ein Nebensatz. Großgeschriebenes am Ende heißt: Es ist keiner. */
const SCHLUSS = `(?:${FINIT}|(?!\\p{L}*(?:heit|keit)\\b)\\p{Ll}{2,}(?:t|en|te|ten))`
const ARTIKEL = 'die|der|das|den|dem|ein|eine|einen|einem|einer|diese|dieser|dieses|diesen|mehrere|alle|beide|sich|unsere|ihre|seine'
const W = '[\\p{L}\\d][\\p{L}\\d/-]*'
/** Bis zu n Wörter ohne Satzzeichen dazwischen. */
const WORTE = (von: number, bis: number) => `(?:${W}\\s+){${von},${bis}}`
const ZU = `(?:zu\\s+\\p{Ll}+n|(?:ab|an|auf|aus|bei|da|dar|ein|fest|fort|her|hin|los|mit|nach|nieder|vor|weg|weiter|wieder|zurück|zusammen)\\p{Ll}*zu\\p{Ll}+n)`
const PRAEP = 'in|im|an|am|auf|aus|bei|beim|mit|nach|von|vom|vor|zu|zum|zur|über|unter|durch|für|gegen|ohne|um|zwischen|während|wegen|aufgrund|anhand|mittels|innerhalb|außerhalb|trotz|seit|bis|laut|gemäß'

type Regel = { regel: string; meldung: string; /** Die benannte Gruppe `x` ist die Stelle. */ muster: string; flags?: string; neu: (x: string, m: RegExpExecArray) => string; passt?: (m: RegExpExecArray, satz: string) => boolean }

/** Ohne Präpositionalgruppen: Steht danach noch ein Nomen oder Pronomen da, könnte es das Subjekt sein. */
const keinAnderesSubjekt = (rest: string) => {
  const kern = rest.split(/[,;.!?:¶]/)[0]
    .replace(new RegExp(`(?<!\\p{L})(${PRAEP})\\s+(?:\\p{Ll}+\\s+){0,4}\\p{Lu}[\\p{L}\\d-]*(?:\\s+(?:der|des)\\s+(?:\\p{Ll}+\\s+)?\\p{Lu}[\\p{L}-]*)?`, 'giu'), ' ')
  return !/\p{Lu}/u.test(kern) && !/(?<!\p{L})(er|sie|es|man|ich|wir|ihr|das|dies|diese|beide|alle|einige|viele|mehrere|zwei|drei)(?!\p{L})/u.test(kern)
}
const komma = (x: string) => `${x},`
const ohneKomma = (x: string) => x.replace(/\s*,/, '')
const INHALT = /^(Problem|Ergebnis|Argument|Risiko|Gefühl|Wissen|Ziel|Glück|Zeichen|Indiz|Phänomen|Beispiel|Fazit|Missverständnis|Versprechen|Vorurteil|Bewusstsein|Verständnis|Prinzip|Gesetz|Axiom|Kriterium|Postulat|Resultat|Faktum|Gerücht|Geständnis)$/

const REGELN: Regel[] = [
  {
    regel: 'TEXWELL_DASS', meldung: 'Hier beginnt ein Nebensatz: „dass“ mit Komma davor.',
    muster: `(?<!\\p{L})(?<x>(?<verb>glaub(?:e|en|t|te|ten)|denk(?:e|en|t)|mein(?:e|en|t)|hoff(?:e|en|t|te|ten)|zeig(?:t|en|te|ten)|seh(?:e|en)|sieht|bedeute(?:t|n)|heißt|erkenn(?:en|t)|erkannt|angenommen|annehmen|folgt|gezeigt|festgestellt|wiss(?:en|t)|weiß|bestätig(?:t|en)|ergibt|bemerkt|vermute(?:t|n)|behaupte(?:t|n)|beweis(?:t|en)|bewiesen|beobachtet|davon|daran|darauf|dazu|dadurch|dafür|daraus|damit)\\s*,?\\s+das)\\s+(?:wir|ich|er|sie|es|man|die|der|das|ein|eine|kein|keine|diese|dieser|dieses)\\s+${WORTE(0, 12)}${SCHLUSS}\\s*[,.;]`,
    neu: (x) => x.replace(/\s*,?\s+das$/, ', dass'), passt: (_, satz) => !satz.endsWith('?'),
  },
  {
    regel: 'TEXWELL_DASS', meldung: 'Hier beginnt ein Nebensatz: „dass“ mit Komma davor.',
    muster: `(?<!\\p{L})(?<x>(?:wichtig|möglich|klar|bekannt|sicher|notwendig|nötig|wahrscheinlich|denkbar|offensichtlich|deutlich|sinnvoll|vorteilhaft|problematisch|auffällig|erforderlich|entscheidend|Tatsache|Annahme|Vermutung|Voraussetzung|Erkenntnis|Aussage|Hypothese)\\s*,\\s+das)\\s+(?:wir|ich|er|sie|es|man|die|der|das|ein|eine|kein|keine|diese|dieser)\\s+${WORTE(1, 12)}${SCHLUSS}\\s*[,.;]`,
    neu: (x) => x.replace(/das$/, 'dass'),
  },
  {
    regel: 'TEXWELL_DAS', meldung: 'Das Wort bezieht sich auf das Nomen davor: „das“ statt „dass“.',
    muster: `(?<!\\p{L})(?:das|dieses|ein|jedes|unser)\\s+(?:\\p{Ll}+\\s+)?(?<nomen>\\p{Lu}[\\p{L}-]+)\\s*,\\s+(?<x>dass)\\s+(?:wir|ich|man|er|sie)\\s+(?:\\p{Ll}+\\s+)?(?:ge\\p{Ll}+|\\p{Ll}+iert|[bve]\\p{Ll}+(?:t|en))\\s+(?:haben|habe|hat|hatten|hatte)(?!\\p{L})`, flags: 'iu',
    neu: () => 'das', passt: (m) => !INHALT.test(m.groups!.nomen),
  },
  {
    regel: 'TEXWELL_KOMMA_UM_ZU', meldung: 'Nach „um“, „ohne“ oder „anstatt“ mit „zu“ steht ein Komma vor dem Hauptsatz.',
    muster: `^(?:Um|Ohne|Anstatt|Statt)\\s+${WORTE(0, 14)}(?<x>${ZU})\\s+(?:${FINIT}|\\p{Ll}+(?:t|en|te|ten)\\s+(?:wir|man|er|sie|es|ich|sich|die|der|das))(?!\\p{L})`,
    neu: komma, passt: (m) => !/^zu (können|müssen|sollen|dürfen|lassen)$/.test(m.groups!.x) || !new RegExp(`^${FINIT}$`, 'u').test(m.groups!.x),
  },
  {
    regel: 'TEXWELL_KOMMA_ES_ZU', meldung: '„Es“ kündigt den Teil mit „zu“ an, davor steht ein Komma.',
    muster: `(?<!\\p{L})(?:Es\\s+(?:ist|war|wäre|wird|wurde|erscheint|scheint)|(?:ist|war|wäre|wird|wurde|erscheint)\\s+es)\\s+(?:(?!nicht\\s+${ZU})\\p{Ll}+\\s+){0,2}(?<x>versucht|möglich|notwendig|nötig|wichtig|sinnvoll|schwierig|schwer|erforderlich|gelungen|einfach|leicht|beabsichtigt|geplant|empfehlenswert|ratsam|hilfreich|üblich|ausreichend)\\s+(?:${ARTIKEL}|${PRAEP})\\s+${WORTE(0, 12)}${ZU}\\s*[,.;¶]`, flags: 'iu',
    neu: komma,
  },
  {
    regel: 'TEXWELL_KOMMA_NOMEN_ZU', meldung: 'Der Teil mit „zu“ hängt von einem Nomen ab, davor steht ein Komma.',
    muster: `(?<!\\p{L})(?<x>in der Lage|(?:die|eine|der) (?:Möglichkeit|Aufgabe|Absicht|Notwendigkeit|Fähigkeit|Gelegenheit)|(?:das|dem|mit dem) Ziel)\\s+(?:${ARTIKEL}|${PRAEP})\\s+${WORTE(0, 12)}${ZU}\\s*[,.;¶]`,
    neu: komma,
  },
  {
    regel: 'TEXWELL_KOMMA_FRAGESATZ', meldung: 'Vor dem Nebensatz fehlt ein Komma.',
    muster: `(?<!\\p{L})(?<x>fragt|fragte|fragten|fragen|weiß|wissen|untersucht|untersuchen|erklärt|erklären|beschreibt|beschreiben|verstehen|klären|geklärt|prüfen|überprüft|überprüfen|bestimmen|entscheiden|entscheidet|zeigt|zeigen)\\s+(?:was|warum|ob|weshalb|wieso|wodurch|womit|wofür)\\s+${WORTE(0, 12)}${SCHLUSS}\\s*[,.;¶]`,
    neu: komma,
  },
  {
    regel: 'TEXWELL_KOMMA_VORFELD', meldung: 'Hier trennt das Komma den Satzanfang vom Verb. Es gehört weg.',
    muster: `^(?:Anders als|Im Gegensatz zu|Im Vergleich zu|In|Im|An|Am|Auf|Aus|Bei|Beim|Mit|Nach|Von|Vor|Zum|Zur|Durch|Für|Gegen|Während|Wegen|Aufgrund|Anhand|Mittels|Innerhalb|Trotz|Seit|Laut|Gemäß)\\s+${WORTE(0, 7)}(?<x>${W}\\s*,)\\s+${FINIT}(?!\\p{L})(?!\\s*,)`,
    neu: ohneKomma, passt: (m) => !new RegExp(`(?<!\\p{L})(${FINIT}|${ZU})(?!\\p{L})`, 'u').test(m[0].split(',')[0]),
  },
  {
    regel: 'TEXWELL_KOMMA_ALS_AUCH', meldung: 'Zwischen „sowohl“ und „als auch“ steht kein Komma.',
    muster: `(?<!\\p{L})sowohl\\s+${WORTE(0, 10)}(?<x>${W}\\s*,)\\s+(?:als|wie)\\s+auch(?!\\p{L})`, flags: 'iu',
    neu: ohneKomma,
  },
  {
    regel: 'TEXWELL_KOMMA_UND', meldung: 'Vor „und“ steht hier kein Komma, es folgt kein ganzer Satz.',
    muster: `^(?:Der|Die|Das|Ein|Eine)\\s+(?:\\p{Ll}+\\s+)?(?<x>\\p{Lu}[\\p{L}-]*\\s*,)\\s+(?:und|oder|sowie)\\s+(?:der|die|das|ein|eine)\\s+(?:\\p{Ll}+\\s+)?\\p{Lu}[\\p{L}-]*\\s+(?:${MEHRZAHL})(?!\\p{L})`,
    neu: ohneKomma,
  },
  {
    regel: 'TEXWELL_KOMMA_UND', meldung: 'Vor „und“ steht hier kein Komma, es folgt kein ganzer Satz.',
    muster: `(?<!\\p{L})(?:wird|werden|wurde|wurden)\\s+${WORTE(0, 8)}(?<x>(?:\\p{Ll}*ge\\p{Ll}+t|\\p{Ll}+iert)\\s*,)\\s+(?:und|oder)\\s+(?:anschließend\\s+|danach\\s+)?(?:\\p{Ll}*ge\\p{Ll}+t|\\p{Ll}+iert)\\s*[.;]`,
    neu: ohneKomma, passt: (m) => !m[0].slice(1).split(/\s*,/)[0].includes(','),
  },
  {
    regel: 'TEXWELL_KOMMA_STIMMT', meldung: 'Hier steht kein Komma.',
    muster: `(?<x>(?:stimmt|stimmen|stimmte|stimmten)\\s*,)\\s+(?:gut\\s+)?mit\\s+${WORTE(1, 8)}überein(?!\\p{L})`,
    neu: ohneKomma,
  },
  {
    regel: 'TEXWELL_WIDER_ERWARTEN', meldung: '„Entgegen der Erwartung“ schreibt sich „wider Erwarten“.',
    muster: `(?:^|(?:${EINZAHL}|${MEHRZAHL}|jedoch|aber)\\s+)(?<x>[Ww]ieder\\s+[Ee]rwarten)(?!\\p{L})(?!\\s*[,.]|\\s+(?:wir|sie|die|dass))`,
    neu: (x) => (x[0] === 'W' ? 'Wider Erwarten' : 'wider Erwarten'),
  },
  {
    regel: 'TEXWELL_MEHRZAHL', meldung: 'Das Subjekt steht in der Mehrzahl, das Verb in der Einzahl.',
    muster: `^(?:Die|Diese|Alle|Beide|Unsere|Einige|Mehrere|Viele)\\s+(?:\\p{Ll}+en?\\s+)?\\p{Lu}[\\p{L}-]*(?:ungen|heiten|keiten|schaften|nisse|ionen|täten|ismen|oren|werte|geräte|daten|Daten|kurven|Kurven|proben|Proben|linien|Linien|tests|Tests|modelle|Modelle|versuche|Versuche|systeme|Systeme|methoden|Methoden)\\s+(?<x>${EINZAHL})(?!\\p{L})(?<rest>.*)`,
    neu: (x) => PAARE.get(x)!, passt: (m) => /^\s*(ein|eine|einen|keine|keinen|deutliche|große)\s/.test(m.groups!.rest) ? nurEinObjekt(m.groups!.rest) : keinAnderesSubjekt(m.groups!.rest),
  },
  {
    regel: 'TEXWELL_EINZAHL', meldung: 'Das Subjekt steht in der Einzahl, das Verb in der Mehrzahl.',
    muster: `^(?:Die|Diese|Eine)\\s+(?:\\p{Ll}+e\\s+)?\\p{Lu}[\\p{L}-]*(?:ung|heit|keit|ion|tät|schaft|anz|enz)\\s+(?:der|des|dieser|dieses)\\s+(?:\\p{Ll}+\\s+)?\\p{Lu}[\\p{L}-]*\\s+(?<x>${MEHRZAHL})(?!\\p{L})(?<rest>.*)`,
    neu: (x) => ZURUECK.get(x)!, passt: (m) => keinAnderesSubjekt(m.groups!.rest),
  },
  {
    regel: 'TEXWELL_EINZAHL', meldung: 'Das Subjekt steht in der Einzahl, das Verb in der Mehrzahl.',
    muster: `^(?:Der|Das|Ein|Dieser|Dieses|Jeder|Jedes)\\s+(?:\\p{Ll}+(?:e|er|es)\\s+)?\\p{Lu}[\\p{L}-]*\\s+(?<x>${MEHRZAHL})(?!\\p{L})(?<rest>.*)`,
    neu: (x) => ZURUECK.get(x)!, passt: (m, satz) => /[.]$/.test(satz) && keinAnderesSubjekt(m.groups!.rest),
  },
  {
    regel: 'TEXWELL_ENDUNG', meldung: 'Nach dieser Präposition fehlt dem Wort vor dem Nomen ein „n“.',
    muster: `(?<!\\p{L})(?:von|mit|aus|bei|nach|seit)\\s+(?<x>(?!heute|heutige|gerade|beinahe|ohne|sowie|je|wie|ende|eine|keine|meine|seine|ihre|unsere|diese|jene|welche|solche|alle|beide|nahe|circa|lange)\\p{Ll}{2,}e)\\s+\\p{Lu}[\\p{L}-]*(?:en|ern|eln)(?!\\p{L})`,
    neu: (x) => `${x}n`,
  },
  {
    // „Regle“ gibt es nur als „ich regle“. Großgeschrieben mitten im Satz fehlt das „r“, und jedes Wörterbuch lässt es durch.
    regel: 'TEXWELL_NOMEN', meldung: 'Als Nomen gibt es das Wort nicht. Fehlt am Ende ein „r“?',
    muster: `(?<![\\p{L}\\d-])(?<x>(?:[\\p{L}\\d]+-)*(?:Reg|Samm|Wechs|Kopp|Wand|Wick|Entwick|Ermitt|Vermitt|\\p{Lu}\\p{Ll}+(?:reg|samm|wechs|kopp|wand|wick))le)(?![\\p{L}-])`,
    neu: (x) => `${x}r`, passt: (m) => m.index > 0 || m[0].includes('-'),
  },
]
/** „zeigt eine Abweichung“: genau ein Nomen, und das mit einem Artikel für „wen oder was“. */
function nurEinObjekt(rest: string) {
  return keinAnderesSubjekt(rest.replace(/^\s*(ein|eine|einen|keine|keinen|deutliche|große)\s+(\p{Ll}+\s+)?\p{Lu}[\p{L}-]*/u, ''))
}

const FERTIG = REGELN.map((r) => ({ ...r, re: new RegExp(r.muster.replace(/ /g, '\\s+'), `dg${r.flags ?? 'u'}`) }))

/** Direkt nach einer Überschrift beginnt ein neuer Satz, auch wenn dazwischen ein Label oder Kommentar steht. */
function nachUeberschrift(text: string): Eigener[] {
  const ohne = text.replace(/(^|[^\\])(%.*)/gm, (_, a: string, k: string) => a + gleichLang(k))
  return [...ohne.matchAll(/\\(?:part|chapter|(?:sub){0,2}section)\*?\s*(?:\[[^\]]*\]\s*)?\{(?:[^{}]|\{[^{}]*\})*\}\s*(?:\\label\s*\{[^{}]*\}\s*)*(?=(\p{Ll}[\p{L}-]+))/gu)]
    .map((m) => ({ von: m.index + m[0].length, bis: m.index + m[0].length + m[1].length, regel: 'TEXWELL_SATZANFANG', meldung: 'Nach einer Überschrift beginnt der Satz mit einem Großbuchstaben.', neu: m[1][0].toUpperCase() + m[1].slice(1) }))
}

export function eigeneFunde(text: string): Eigener[] {
  const funde: Eigener[] = nachUeberschrift(text)
  for (const { ab, text: satz } of saetze(ebnen(text))) {
    for (const r of FERTIG) {
      r.re.lastIndex = 0
      for (let m; (m = r.re.exec(satz)); ) {
        const [a, b] = m.indices!.groups!.x, von = ab + a, bis = ab + b
        // Steckt LaTeX in der Stelle, ginge es beim Ersetzen verloren.
        if (text.slice(von, bis) === satz.slice(a, b) && (r.passt?.(m, satz) ?? true) && !funde.some((f) => f.von < bis && f.bis > von)) funde.push({ von, bis, regel: r.regel, meldung: r.meldung, neu: r.neu(satz.slice(a, b), m) })
      }
    }
  }
  return funde.sort((x, y) => x.von - y.von)
}
