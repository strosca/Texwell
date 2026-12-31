// Was sich aus den Texten eines Projekts ablesen lässt, ohne es zu öffnen. Reine Funktionen.
import type { Projekttext } from '../../gemeinsam/rust'
import { gliederung } from '../editor/gliederung'
import { hauptdateiRaten, ohneKommentare, woerter } from '../projekt/index'

export function lesen(texte: Projekttext[], gemerkt: string | null) {
  const haupt = gemerkt && texte.some((t) => t.pfad === gemerkt) ? gemerkt : hauptdateiRaten(texte)
  if (!haupt) return { haupt: null, woerter: 0, titel: '' }
  const { dateien } = gliederung(haupt, texte), teile = texte.filter((t) => dateien.has(t.pfad))
  return { haupt, woerter: teile.reduce((n, t) => n + woerter(t.text), 0), titel: titel(teile.map((t) => ohneKommentare(t.text)).join('\n')) }
}

function titel(text: string): string {
  for (const muster of [/\\title\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/, /\\newcommand\*?\s*\{?\\titel\}?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/]) {
    const roh = muster.exec(text)?.[1]
    const rein = roh?.replace(/\\\\(\[[^\]]*\])?|~/g, ' ').replace(/\\([&%#_$])/g, '$1').replace(/\\[a-zA-Z]+\*?\s*/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
    if (rein) return rein
  }
  return ''
}

export function wann(ms: number, jetzt = new Date()): string {
  const d = new Date(ms), tag = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const her = Math.round((tag(jetzt) - tag(d)) / 86_400_000), zeit = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (her === 0) return `heute, ${zeit}`
  if (her === 1) return `gestern, ${zeit}`
  return `${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}, ${zeit}`
}

export const groesse = (bytes: number) => (bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`)
