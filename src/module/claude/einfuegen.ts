// „Auswahl an Claude“ und „Fehler an Claude“: legt etwas ins Eingabefeld. Abschicken muss der Nutzer.
import type { Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { fundBei } from '../sprache/unterstreichen'
import type { Problem } from '../kompilieren/log'
import type { Anhang } from './anhang'
import { erlaubt, useClaude, zeigen } from './chat'

/** Mehr Striche, als im Text selbst vorkommen. */
const zaun = (text: string) => '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)))

export function stelle(pfad: string, von: number, bis: number, text: string) {
  const z = zaun(text)
  return { name: `${pfad.split('/').pop()}:${von === bis ? von : `${von}–${bis}`}`, text: `Markierte Stelle in ${pfad}, ${von === bis ? `Zeile ${von}` : `Zeilen ${von} bis ${bis}`}:\n${z}\n${text}\n${z}` }
}

export function fehlertext(probleme: Problem[]) {
  const eins = probleme[0], wo = (p: Problem) => (p.pfad ? `${p.pfad}${p.zeile ? `, Zeile ${p.zeile}` : ''}` : 'ohne Ort')
  const art = { fehler: 'Fehler', klein: 'Kleiner Fehler', warnung: 'Warnung', hinweis: 'Hinweis' }
  return {
    name: probleme.length > 1 ? `${probleme.length} Meldungen` : `${art[eins.art]}${eins.pfad ? ` ${eins.pfad.split('/').pop()}${eins.zeile ? `:${eins.zeile}` : ''}` : ''}`,
    text: `Beim Kompilieren gemeldet:\n${probleme.map((p) => `- ${art[p.art]} (${wo(p)}): ${p.text}${p.original && p.original !== p.text ? ` [${p.original}]` : ''}`).join('\n')}`,
  }
}

const anClaude = ({ name, text }: { name: string; text: string }) => erlaubt(() => {
  // Im Terminal als eingefügter Text, sonst schickte jeder Zeilenumbruch schon ab.
  if (useClaude.getState().ansicht === 'terminal') void rust.claudeEingabe(`\x1b[200~${text.replaceAll('\x1b', '')}\n\x1b[201~`).catch(melden)
  else dispatchEvent(new CustomEvent<Anhang>('claude-anhang', { detail: { id: crypto.randomUUID(), name, block: { type: 'text', text } } }))
  zeigen(true)
})
export const fehlerAnClaude = (probleme: Problem[]) => anClaude(fehlertext(probleme))

/** Ohne Auswahl die Zeile am Cursor. */
function auswahlAnClaude(view: EditorView, pfad: string) {
  const { from, to, empty } = view.state.selection.main, { doc } = view.state
  const von = doc.lineAt(from), bis = doc.lineAt(to)
  // Endet die Auswahl am Anfang einer Zeile, gehört diese nicht mehr dazu.
  const letzte = !empty && to === bis.from && bis.number > von.number ? bis.number - 1 : bis.number
  const text = empty ? von.text : doc.sliceString(from, to)
  if (text.trim()) anClaude(stelle(pfad, von.number, letzte, text.replace(/\n$/, '')))
  else zeigen(true)
}

function menue(x: number, y: number, eintraege: [string, string, () => void][]) {
  const dom = Object.assign(document.createElement('div'), { className: 'menue' })
  dom.setAttribute('role', 'menu')
  const weg = () => { dom.remove(); for (const n of ['pointerdown', 'blur', 'wheel'] as const) removeEventListener(n, daneben, true); removeEventListener('keydown', taste, true) }
  const daneben = (e: Event) => { if (!(e.target instanceof Node && dom.contains(e.target))) weg() }
  const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault() } if (!dom.contains(e.target as Node) || e.key === 'Escape') weg() }
  for (const [name, kuerzel, tun] of eintraege) {
    const k = document.createElement('button')
    k.setAttribute('role', 'menuitem')
    k.append(name, Object.assign(document.createElement('small'), { textContent: kuerzel }))
    // Der Editor soll Auswahl und Fokus behalten.
    k.onpointerdown = k.onmousedown = (e) => e.preventDefault()
    k.onclick = () => { weg(); tun() }
    dom.append(k)
  }
  document.body.append(dom)
  dom.style.left = `${Math.max(8, Math.min(x, innerWidth - dom.offsetWidth - 8))}px`
  dom.style.top = `${Math.max(8, Math.min(y, innerHeight - dom.offsetHeight - 8))}px`
  for (const n of ['pointerdown', 'blur', 'wheel'] as const) addEventListener(n, daneben, true)
  addEventListener('keydown', taste, true)
}

/** `datei` als Funktion, weil sich der Name beim Umbenennen ändert. */
export const auswahl = (datei: () => string): Extension => [
  keymap.of([{ key: 'Mod-Shift-k', run: (view) => (auswahlAnClaude(view, datei()), true), preventDefault: true }]),
  EditorView.domEventHandlers({
    contextmenu: (e, view) => {
      const { from, to, empty } = view.state.selection.main
      const pos = empty ? null : view.posAtCoords({ x: e.clientX, y: e.clientY })
      if (pos === null || pos < from || pos > to) return false
      // Ist nur ein unterstrichenes Wort markiert, gehört der Rechtsklick der Rechtschreibung.
      const fund = fundBei(view.state, pos)
      if (fund && fund.von <= from && fund.bis >= to) return false
      e.preventDefault()
      const kopieren = (befehl: string) => () => { view.focus(); document.execCommand(befehl) }
      menue(e.clientX, e.clientY, [
        ['Auswahl an Claude', 'Strg+Umschalt+K', () => auswahlAnClaude(view, datei())],
        ['Kopieren', 'Strg+C', kopieren('copy')],
        ['Ausschneiden', 'Strg+X', kopieren('cut')],
      ])
      return true
    },
  }),
]
