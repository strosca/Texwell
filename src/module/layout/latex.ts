// Kleine Helfer, um LaTeX Zeichen für Zeichen zu lesen.
export type Stueck = { text: string; von: number; bis: number }

export const kommentarEnde = (t: string, i: number) => { const n = t.indexOf('\n', i); return n < 0 ? t.length : n }

/** Der Befehl ab `\`. Ein Stern gehört zum Namen. */
export function befehlAb(t: string, i: number): { name: string; bis: number } {
  const m = /^[a-zA-Z@]+\*?/.exec(t.slice(i + 1, i + 60))
  return m ? { name: m[0], bis: i + 1 + m[0].length } : { name: t[i + 1] ?? '', bis: Math.min(t.length, i + 2) }
}

function leer(t: string, i: number) {
  const m = /^[ \t]*(?:%[^\n]*)?\n?[ \t]*/.exec(t.slice(i, i + 500))!
  return i + m[0].length
}

function klammer(t: string, i: number, auf: string, zu: string): Stueck | null {
  const ab = leer(t, i)
  if (t[ab] !== auf) return null
  let geschweift = 0, tiefe = 0
  for (let k = ab; k < t.length; k++) {
    const c = t[k]
    if (c === '\\') { k++; continue }
    if (c === '%') { k = kommentarEnde(t, k); continue }
    if (auf === '[' && c === '{') geschweift++
    else if (auf === '[' && c === '}') geschweift--
    else if (geschweift) continue
    else if (c === auf) tiefe++
    else if (c === zu && !--tiefe) return { text: t.slice(ab + 1, k), von: ab + 1, bis: k + 1 }
  }
  return null
}
export const argument = (t: string, i: number) => klammer(t, i, '{', '}')
export const option = (t: string, i: number) => klammer(t, i, '[', ']')

/** Ende eines Befehls mit allen Argumenten, die direkt folgen. `mitName`: davor steht ein Befehlsname, wie bei `\newcommand\x{…}`.
 *  Ohne ihn müssen die Argumente in derselben Zeile beginnen, sonst zählte die nächste Gruppe im Text dazu. */
export function schwanz(t: string, i: number, mitName = false): number {
  let bis = i
  const name = /^\s*\\[a-zA-Z@]+(?=\s*[[{])/.exec(t.slice(i, i + 100))
  if (mitName && name) bis += name[0].length
  for (;;) {
    if (!mitName && !/^[ \t]*[[{]|^%[^\n]*\n/.test(t.slice(bis, bis + 500))) return bis
    const a = option(t, bis) ?? argument(t, bis)
    if (!a) return bis
    bis = a.bis
  }
}

/** Selbst geschriebene Befehle mit Argumenten. `zahl`: so viele stehen in geschweiften Klammern, `freiwillig`: so viele davor in eckigen. */
export function eigeneBefehle(t: string): { name: string; zahl: number; freiwillig: number; inhalt: string }[] {
  const liste: ReturnType<typeof eigeneBefehle> = []
  for (const m of t.matchAll(/(?<!%[^\n]*)\\(?:(?:(?:re)?new|provide|DeclareRobust)[cC]ommand\*?\s*\{?\s*\\([a-zA-Z@]+)\s*\}?\s*\[(\d)\]\s*(\[[^\]]*\])?|(?:New|Renew|Declare|Provide)DocumentCommand\s*\{?\s*\\([a-zA-Z@]+)\s*\}?\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}|[gex]?def\s*\\([a-zA-Z@]+)((?:#\d)+))\s*(?=\{)/g)) {
    const inhalt = argument(t, m.index + m[0].length)?.text ?? '', name = m[1] ?? m[4] ?? m[6]
    if (m[1]) liste.push({ name, zahl: Number(m[2]) - (m[3] ? 1 : 0), freiwillig: m[3] ? 1 : 0, inhalt })
    else if (m[4]) { const arten = m[5].replace(/\{[^{}]*\}/g, ''), zahl = (arten.match(/m/g) ?? []).length; liste.push({ name, zahl, freiwillig: (arten.match(/[a-zA-Z]/g) ?? []).length - zahl, inhalt }) }
    else liste.push({ name, zahl: m[7].length / 2, freiwillig: 0, inhalt })
  }
  return liste
}

/** Ein eigener Befehl, hinter dem eine Überschrift steckt, etwa `\mychapter`. `titel`: welches Argument sie ist, ab 1. */
export type Kopfbefehl = { name: string; ebene: string; zahl: number; freiwillig: number; titel: number; /** Setzt LaTeX dort eine Nummer? */ nummer: boolean }

export function ueberschriftbefehle(t: string): Kopfbefehl[] {
  return eigeneBefehle(t).flatMap((d) => {
    const rein = d.inhalt.replace(/(^|[^\\])%.*/gm, '$1')
    const echt = /\\(chapter|section|subsection|subsubsection|addchap|addsec)\b(?!\s*\})(\*?)(?:\s*\[[^\]]*\])?\s*(\{[^]*)/.exec(rein)
    const m = echt ?? /\\addcontentsline\s*\{toc\}\s*\{(chapter|section|subsection)\}()\s*(\{[^]*)/.exec(rein) ?? /\\(markboth|chaptermark)\b()\s*(\{[^]*)/.exec(rein)
    const titel = Number(/#(\d)/.exec(m ? argument(m[3], 0)?.text ?? '' : '')?.[1] ?? 0) - d.freiwillig
    if (!m || titel < 1 || titel > d.zahl) return []
    const ebene = /^(markboth|chaptermark)$/.test(m[1]) ? 'chapter' : m[1]
    return [{ name: d.name, ebene, zahl: d.zahl, freiwillig: d.freiwillig, titel, nummer: (!!echt && !echt[2] && !ebene.startsWith('add')) || new RegExp(`\\\\(ref)?stepcounter\\s*\\{${ebene}\\}`).test(rein) }]
  })
}

/** Leert, was eigene Befehle erst später tun. Zeilen und Spalten bleiben gleich. */
export function ohneBefehlsinhalt(t: string): string {
  let aus = t
  for (const m of t.matchAll(/(?<!(?<!\\)%[^\n]*)\\(?:(?:(?:re)?new|provide|DeclareRobust)[cC]ommand\*?\s*\{?\s*\\(?!the)[a-zA-Z@]+\s*\}?|(?:New|Renew|Declare|Provide)DocumentCommand\s*\{?\s*\\[a-zA-Z@]+\s*\}?|(?:re)?newenvironment\*?\s*\{[^{}]*\}|[gex]?def\s*\\(?!the)[a-zA-Z@]+(?:#\d)*)/g)) {
    const ab = m.index + m[0].length, bis = schwanz(t, ab, true)
    aus = aus.slice(0, ab) + aus.slice(ab, bis).replace(/[^\n]/g, ' ') + aus.slice(bis)
  }
  return aus
}
