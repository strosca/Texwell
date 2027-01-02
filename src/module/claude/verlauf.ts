// Übersetzt die JSON-Zeilen von Claude Code in das, was der Chat zeigt. Reine Funktionen, ohne Oberfläche.
import type { Aenderung } from '../../gemeinsam/rust'

export type Anlage = { name: string; bild?: string }
export type Eintrag =
  | { art: 'nutzer'; text: string; anlagen: Anlage[] }
  | { art: 'text'; text: string; offen: boolean }
  | { art: 'werkzeug'; id: string; name: string; eingabe: Record<string, unknown>; ergebnis: string | null; fehler: boolean }
  | { art: 'hinweis'; text: string; anmelden?: boolean }
  /** Der Stand vor der Bearbeitung liegt in der Historie. */
  | { art: 'gesichert'; stand: number }
  /** Was sich zwischen zwei Ständen geändert hat. */
  | { art: 'aenderungen'; vorher: number; nachher: number; text: string; dateien: (Aenderung & { auchDu: boolean; zurueck: boolean })[] }

export type Frage = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }
export type Anfrage = { id: string; name: string; eingabe: Record<string, unknown>; vorschlaege: Record<string, unknown>[] }
export type Befehl = { name: string; description: string }
export type Modell = { value: string; displayName: string; description?: string }

/** Verbrauchter Anteil eines Limits im Abo, in Prozent. `bis`: Dann beginnt es von vorn. */
export type Verbrauch = { art: 'fenster' | 'woche'; prozent: number; bis: number | null }

export type Verlauf = {
  eintraege: Eintrag[]
  anfragen: Anfrage[]
  laeuft: boolean
  /** Unterhaltung, die sich fortsetzen lässt. */
  sitzung: string | null
  modus: string
  befehle: Befehl[]
  modelle: Modell[]
  /** Das Modell, das zuletzt geantwortet hat. */
  modell: string
  /** Leer, wenn Claude Code dazu nichts sagt. */
  verbrauch: Verbrauch[]
}
export const LEER: Verlauf = { eintraege: [], anfragen: [], laeuft: false, sitzung: null, modus: 'default', befehle: [], modelle: [], modell: '', verbrauch: [] }

type Json = Record<string, any>
/** Alle anderen lehnt der Windows-Teil ab, weil sie Rechte ändern könnten. */
const BEFEHLE = ['compact', 'context', 'cost', 'usage', 'model']

const uhrzeit = (sekunden: number) => new Date(sekunden * 1000).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })

/** Kennung der Frage nach dem Verbrauch. Sie ist nicht dokumentiert: Passt etwas nicht, gibt es eben keine Anzeige. */
export const VERBRAUCH = 'texwell-verbrauch'
function verbrauch(r: Json | undefined): Verbrauch[] {
  const eins = (art: Verbrauch['art'], l: Json | null | undefined): Verbrauch[] => {
    if (typeof l?.utilization !== 'number') return []
    const bis = Date.parse(l.resets_at)
    return [{ art, prozent: Math.min(100, Math.max(0, Math.round(l.utilization))), bis: Number.isNaN(bis) ? null : bis }]
  }
  return [...eins('fenster', r?.rate_limits?.five_hour), ...eins('woche', r?.rate_limits?.seven_day)]
}

function ergebnistext(inhalt: unknown): string {
  if (typeof inhalt === 'string') return inhalt
  if (!Array.isArray(inhalt)) return ''
  return inhalt.map((b: Json) => (b.type === 'text' ? b.text : b.type === 'image' ? '[Bild]' : '')).filter(Boolean).join('\n')
}

/** Ein fertiger Textblock ersetzt den, der beim Schreiben schon Stück für Stück erschienen ist. */
function textFertig(liste: Eintrag[], text: string): Eintrag[] {
  const i = liste.findLastIndex((e) => e.art === 'text' && e.offen)
  const neu: Eintrag = { art: 'text', text, offen: false }
  if (i >= 0) return text.trim() ? liste.with(i, neu) : liste.toSpliced(i, 1)
  return text.trim() ? [...liste, neu] : liste
}
const alleZu = (liste: Eintrag[]) => liste.flatMap((e) => (e.art !== 'text' || !e.offen ? [e] : e.text.trim() ? [{ ...e, offen: false }] : []))

function strom(v: Verlauf, e: Json): Verlauf {
  if (e.type === 'message_start') return { ...v, laeuft: true }
  if (e.type === 'content_block_start' && e.content_block?.type === 'text')
    return { ...v, eintraege: [...alleZu(v.eintraege), { art: 'text', text: e.content_block.text ?? '', offen: true }] }
  if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
    const i = v.eintraege.findLastIndex((x) => x.art === 'text' && x.offen)
    const alt = v.eintraege[i]
    if (alt?.art === 'text') return { ...v, eintraege: v.eintraege.with(i, { ...alt, text: alt.text + e.delta.text }) }
  }
  return v
}

function vonClaude(v: Verlauf, z: Json): Verlauf {
  let eintraege = v.eintraege
  const anmelden = z.error === 'authentication_failed'
  for (const b of z.message?.content ?? []) {
    if (b.type === 'text' && anmelden) eintraege = [...alleZu(eintraege), { art: 'hinweis', text: 'Claude Code ist nicht angemeldet.', anmelden: true }]
    else if (b.type === 'text') eintraege = textFertig(eintraege, b.text)
    else if (b.type === 'tool_use') eintraege = [...eintraege, { art: 'werkzeug', id: b.id, name: b.name, eingabe: b.input ?? {}, ergebnis: null, fehler: false }]
  }
  const modell = z.message?.model
  return { ...v, eintraege, modell: modell && modell !== '<synthetic>' ? modell : v.modell }
}

function vomWerkzeug(v: Verlauf, z: Json): Verlauf {
  const inhalt = z.message?.content
  if (!Array.isArray(inhalt)) return v
  let { eintraege } = v
  for (const b of inhalt as Json[]) {
    if (b.type === 'text' && /^\[Request interrupted/.test(b.text)) eintraege = [...alleZu(eintraege), { art: 'hinweis', text: 'Abgebrochen.' }]
    if (b.type !== 'tool_result') continue
    eintraege = eintraege.map((e) => (e.art === 'werkzeug' && e.id === b.tool_use_id ? { ...e, ergebnis: ergebnistext(b.content), fehler: !!b.is_error } : e))
  }
  return { ...v, eintraege }
}

function fertig(v: Verlauf, z: Json): Verlauf {
  let eintraege = alleZu(v.eintraege)
  const ab = eintraege.findLastIndex((e) => e.art === 'nutzer')
  const stumm = !eintraege.slice(ab + 1).some((e) => e.art !== 'werkzeug' && e.art !== 'gesichert')
  const text = typeof z.result === 'string' ? z.result : Array.isArray(z.errors) ? z.errors.join('\n') : ''
  if (stumm && text.trim()) eintraege = [...eintraege, z.is_error ? { art: 'hinweis', text } : { art: 'text', text, offen: false }]
  else if (stumm && z.is_error) eintraege = [...eintraege, { art: 'hinweis', text: 'Claude konnte nicht antworten.' }]
  return { ...v, eintraege, anfragen: [], laeuft: false }
}

export function lesen(v: Verlauf, z: Json): Verlauf {
  // Was Unteragenten schreiben, bleibt außen vor. Zu sehen ist nur, dass sie arbeiten.
  if (z.parent_tool_use_id) return v
  switch (z.type) {
    case 'stream_event': return strom(v, z.event ?? {})
    case 'assistant': return vonClaude(v, z)
    case 'user': return vomWerkzeug(v, z)
    case 'result': return fertig({ ...v, sitzung: z.session_id ?? v.sitzung }, z)
    case 'system':
      if (z.subtype === 'init') return { ...v, laeuft: true, sitzung: z.session_id ?? v.sitzung, modus: z.permissionMode ?? v.modus }
      if (z.subtype === 'status' && z.permissionMode) return { ...v, modus: z.permissionMode }
      if (z.subtype === 'compact_boundary') return { ...v, eintraege: [...v.eintraege, { art: 'hinweis', text: 'Claude hat den bisherigen Verlauf zusammengefasst.' }] }
      return v
    case 'control_response': {
      const r = z.response?.response
      if (z.response?.request_id === VERBRAUCH) return { ...v, verbrauch: verbrauch(r) }
      if (z.response?.subtype === 'error') return { ...v, eintraege: [...v.eintraege, { art: 'hinweis', text: `Das ging nicht: ${z.response.error}` }] }
      if (!r?.commands) return r?.mode ? { ...v, modus: r.mode } : v
      return { ...v, befehle: r.commands.filter((b: Json) => BEFEHLE.includes(b.name)), modelle: r.models ?? [], modus: r.current_permission_mode ?? v.modus }
    }
    case 'control_request': {
      const r = z.request ?? {}
      if (r.subtype !== 'can_use_tool') return v
      return { ...v, anfragen: [...v.anfragen, { id: z.request_id, name: r.tool_name, eingabe: r.input ?? {}, vorschlaege: r.permission_suggestions ?? [] }] }
    }
    case 'control_cancel_request': return { ...v, anfragen: v.anfragen.filter((a) => a.id !== z.request_id) }
    case 'rate_limit_event': {
      const i = z.rate_limit_info ?? {}
      if (i.status !== 'rejected') return v
      return { ...v, eintraege: [...v.eintraege, { art: 'hinweis', text: `Das Limit deines Abos ist erreicht${i.resetsAt ? `. Weiter geht es ${uhrzeit(i.resetsAt)} Uhr` : ''}.` }] }
    }
    default: return v
  }
}

/** Steuerfragen, die Texwell nicht kennt. Ohne Antwort würde Claude Code warten. */
export const unbekannteFrage = (z: Json) => z.type === 'control_request' && z.request?.subtype !== 'can_use_tool'

export const erlauben = (a: Anfrage, eingabe = a.eingabe, immer = false) => ({
  behavior: 'allow',
  updatedInput: eingabe,
  // „Immer“ gilt nur für diese Sitzung. Texwell schreibt keine Regeln in das Projekt.
  ...(immer && { updatedPermissions: a.vorschlaege.map((s) => ({ ...s, destination: 'session' })) }),
})
export const ablehnen = (message = 'Der Nutzer hat das abgelehnt.') => ({ behavior: 'deny', message })

/** Werkzeuge, die Dateien ändern. Was andere anrichten, zeigt sich am Ende der Antwort. */
export const AENDERT = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']

/** Meldet den gesicherten Stand vor der ersten Änderung, die neu dazugekommen ist. */
export function sicherungMelden(alt: Eintrag[], neu: Eintrag[], stand: number): Eintrag[] {
  const bekannt = new Set(alt.flatMap((e) => (e.art === 'werkzeug' ? [e.id] : [])))
  const i = neu.findIndex((e) => e.art === 'werkzeug' && AENDERT.includes(e.name) && !bekannt.has(e.id))
  return i < 0 ? neu : neu.toSpliced(i, 0, { art: 'gesichert', stand })
}

/** Der Anfang einer Nachricht, für die Historie. */
export function kurz(text: string) {
  const zeile = text.trim().split('\n')[0]
  return zeile.length > 60 ? `${zeile.slice(0, 60).trimEnd()}…` : zeile || 'ohne Text'
}

const NAMEN: Record<string, string> = {
  Read: 'Liest', Edit: 'Ändert', MultiEdit: 'Ändert', Write: 'Schreibt', NotebookEdit: 'Ändert', Glob: 'Sucht Dateien', Grep: 'Sucht', LS: 'Sieht nach',
  Bash: 'Führt aus', PowerShell: 'Führt aus', WebFetch: 'Liest Webseite', WebSearch: 'Sucht im Web', Task: 'Unteragent', Agent: 'Unteragent', Skill: 'Benutzt',
  TodoWrite: 'Plant Schritte', AskUserQuestion: 'Fragt dich', ExitPlanMode: 'Legt einen Plan vor', ToolSearch: 'Sucht Werkzeuge',
}

export function relativ(pfad: string, projekt: string) {
  const p = pfad.replaceAll('\\', '/'), w = `${projekt.replaceAll('\\', '/').replace(/\/$/, '')}/`
  return p.toLowerCase().startsWith(w.toLowerCase()) ? p.slice(w.length) : p
}

/** Eine Zeile, die sagt, was Claude gerade tut. */
export function beschreiben(name: string, eingabe: Record<string, unknown>, projekt: string): { tut: string; was: string } {
  const text = (k: string) => (typeof eingabe[k] === 'string' ? (eingabe[k] as string) : '')
  const pfad = text('file_path') || text('path') || text('notebook_path')
  const was = text('command') || text('pattern') || (pfad && relativ(pfad, projekt)) || text('url') || text('query') || text('description') || text('skill')
  return { tut: NAMEN[name] ?? name.replace(/^mcp__/, '').replaceAll('__', ': '), was }
}

export type Zeile = { art: 'weg' | 'neu' | 'gleich'; text: string }

/** Vorher und nachher, ohne die gleichen Zeilen am Anfang und Ende. */
export function vergleich(eingabe: Record<string, unknown>): Zeile[] {
  const paare = Array.isArray(eingabe.edits) ? (eingabe.edits as Json[]) : [eingabe]
  return paare.flatMap((p) => {
    const alt = typeof p.old_string === 'string' ? p.old_string.split('\n') : [], neu = String(p.new_string ?? p.content ?? '').split('\n')
    let a = 0, b = 0
    while (a < alt.length && a < neu.length && alt[a] === neu[a]) a++
    while (b < alt.length - a && b < neu.length - a && alt.at(-1 - b) === neu.at(-1 - b)) b++
    const zeilen = (art: Zeile['art'], liste: string[]) => liste.map((text) => ({ art, text }))
    return [
      ...zeilen('gleich', alt.slice(Math.max(0, a - 1), a)), ...zeilen('weg', alt.slice(a, alt.length - b)),
      ...zeilen('neu', neu.slice(a, neu.length - b)), ...zeilen('gleich', b ? alt.slice(alt.length - b, alt.length - b + 1) : []),
    ]
  })
}
