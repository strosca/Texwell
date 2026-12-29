// Claude oben rechts über der App: zuerst nur eine Eingabezeile, nach dem Absenden der ganze Chat.
// Ausblenden versteckt nur. Die Sitzung läuft in chat.ts weiter.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ClaudeZeichen, Symbol } from '../../gemeinsam/Symbol'
import { useProjekt } from '../projekt/projekt'
import { Geaendert, Gesichert } from './Aenderungen'
import { Aenderung, Rueckfrage } from './Anfragen'
import type { Anhang } from './anhang'
import { modellWaehlen, modusWaehlen, neueUnterhaltung, useClaude, zeigen, zumChat, zumTerminal } from './chat'
import { Eingabe } from './Eingabe'
import { Markdown } from './Markdown'
import { Terminal } from './Terminal'
import { beschreiben, type Eintrag } from './verlauf'

const MODI: Record<string, string> = { default: 'Fragt vor Änderungen', acceptEdits: 'Ändert Dateien selbst', plan: 'Plant nur', auto: 'Entscheidet selbst' }
const ANDERE: Record<string, string> = { bypassPermissions: 'Darf alles ohne Rückfrage', dontAsk: 'Lehnt Rückfragen ab' }

export function ClaudeKnopf() {
  const { offen, laeuft, neues, anfragen } = useClaude()
  const wartet = anfragen.length > 0
  return (
    <button className={`knopf claude-knopf ${laeuft ? 'laeuft' : ''}`} aria-expanded={offen} title="Claude ein- oder ausblenden (Strg+K)" onClick={() => zeigen()}>
      <ClaudeZeichen /><span>Claude</span>
      {!offen && (neues || wartet) && <i className="punkt" title={wartet ? 'Claude wartet auf deine Antwort' : 'Claude ist fertig'} />}
    </button>
  )
}

function Werkzeug({ e }: { e: Eintrag & { art: 'werkzeug' } }) {
  const projekt = useProjekt((s) => s.projekt?.pfad ?? '')
  const { tut, was } = beschreiben(e.name, e.eingabe, projekt)
  const aendert = 'old_string' in e.eingabe || 'edits' in e.eingabe || 'content' in e.eingabe
  const zeilen = e.ergebnis?.trim() ?? ''
  return (
    <details className={`werkzeug ${e.ergebnis === null ? 'offen' : ''} ${e.fehler ? 'schlecht' : ''}`}>
      <summary title={was}><span>{tut}</span> <code>{was}</code></summary>
      {aendert && <Aenderung eingabe={e.eingabe} />}
      {zeilen && (!aendert || e.fehler) && <pre className="aenderung">{zeilen.length > 4000 ? `${zeilen.slice(0, 4000)}\n…` : zeilen}</pre>}
    </details>
  )
}

function Beitrag({ e }: { e: Eintrag }) {
  switch (e.art) {
    case 'text': return <Markdown text={e.text} />
    case 'werkzeug': return <Werkzeug e={e} />
    case 'hinweis': return <p className="hinweis">{e.text}{e.anmelden && <button className="knopf zweit" onClick={zumTerminal}>Im Terminal anmelden</button>}</p>
    case 'gesichert': return <Gesichert stand={e.stand} />
    case 'aenderungen': return <Geaendert a={e} />
    case 'nutzer': return (
      <div className="frage">
        {e.anlagen.length > 0 && <div className="anlagen">{e.anlagen.map((a, i) => a.bild ? <img key={i} src={a.bild} alt={a.name} /> : <span key={i} className="anlage"><Symbol name="datei" /><span>{a.name}</span></span>)}</div>}
        {e.text}
      </div>
    )
  }
}

function Verlauf() {
  const { eintraege, anfragen, laeuft } = useClaude()
  const liste = useRef<HTMLDivElement>(null)
  // Mitlaufen, solange der Nutzer unten ist. Wer hochscrollt, liest in Ruhe.
  const unten = useRef(true)
  const letzter = eintraege.at(-1)
  useLayoutEffect(() => {
    const l = liste.current!
    if (letzter?.art === 'nutzer') unten.current = true
    if (unten.current) l.scrollTop = l.scrollHeight
  }, [eintraege, anfragen, laeuft])
  useEffect(() => {
    const l = liste.current!
    const o = new ResizeObserver(() => { if (unten.current) l.scrollTop = l.scrollHeight })
    o.observe(l)
    return () => o.disconnect()
  }, [])
  const schreibt = letzter?.art === 'text' && letzter.offen && letzter.text
  return (
    <div className="verlauf" ref={liste} role="log" aria-label="Unterhaltung mit Claude" tabIndex={-1}
      onScroll={(e) => { const l = e.currentTarget; unten.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40 }}>
      {eintraege.map((e, i) => <Beitrag key={i} e={e} />)}
      {anfragen.map((a) => <Rueckfrage key={a.id} a={a} />)}
      {laeuft && !anfragen.length && !schreibt && <p className="arbeitet" role="status">Claude arbeitet <i /><i /><i /></p>}
    </div>
  )
}

function Fuss() {
  const { modus, modelle, modell, wunschmodell, breit } = useClaude()
  const modi = modus in MODI ? MODI : { ...MODI, [modus]: ANDERE[modus] ?? modus }
  return (
    <div className="fuss">
      <select aria-label="Was Claude darf" value={modus} onChange={(e) => modusWaehlen(e.target.value)}>
        {Object.entries(modi).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      {modelle.length > 0 && (
        <select aria-label="Modell" title={modell && `Zuletzt geantwortet hat ${modell}`} value={wunschmodell || 'default'} onChange={(e) => modellWaehlen(e.target.value === 'default' ? '' : e.target.value)}>
          {modelle.map((m) => <option key={m.value} value={m.value} title={m.description}>{m.value === 'default' ? 'Standardmodell' : m.displayName}</option>)}
        </select>
      )}
      <span className="fuellung" />
      <button className="knopf" title="Neue Unterhaltung" aria-label="Neue Unterhaltung" onClick={neueUnterhaltung}><Symbol name="neu" /></button>
      <button className="knopf" title="Im Terminal weitermachen" aria-label="Im Terminal weitermachen" onClick={zumTerminal}><Symbol name="terminal" /></button>
      <Breite breit={breit} />
    </div>
  )
}

const Breite = ({ breit }: { breit: boolean }) => (
  <button className="knopf" title={breit ? 'Schmaler' : 'Breiter'} aria-label={breit ? 'Schmaler' : 'Breiter'} onClick={() => useClaude.setState({ breit: !breit })}><Symbol name="breite" /></button>
)

export function ClaudeEbene() {
  const { offen, breit, ansicht, eintraege, anfragen } = useClaude()
  const [anhaenge, setAnhaenge] = useState<Anhang[]>([])
  const [ziel, setZiel] = useState(false)
  const ebene = useRef<HTMLElement>(null)
  const terminal = ansicht === 'terminal'
  const gross = terminal || eintraege.length > 0 || anfragen.length > 0

  useEffect(() => {
    const dazu = (e: Event) => setAnhaenge((alle) => [...alle, (e as CustomEvent<Anhang>).detail])
    addEventListener('claude-anhang', dazu)
    return () => removeEventListener('claude-anhang', dazu)
  }, [])
  useEffect(() => {
    if (!offen) return
    const daneben = (e: PointerEvent) => {
      const wo = e.target as Element
      if (!ebene.current?.contains(wo) && !wo.closest?.('.claude-knopf, dialog')) zeigen(false)
    }
    // Im Terminal gehört Escape Claude Code. Ein offener Dialog schließt sich zuerst selbst.
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && !terminal && !document.querySelector('dialog[open]') && zeigen(false)
    addEventListener('pointerdown', daneben, true)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('pointerdown', daneben, true)
      removeEventListener('keydown', taste)
    }
  }, [offen, terminal])

  const mitDateien = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')
  return (
    <aside ref={ebene} className={`claude-ebene ${gross ? 'gross' : ''} ${breit ? 'breit' : ''} ${ziel ? 'ziel' : ''}`} data-offen={offen} inert={!offen} aria-label="Claude"
      onDragOver={(e) => { if (mitDateien(e) && !terminal) { e.preventDefault(); setZiel(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setZiel(false) }}
      onDrop={(e) => {
        setZiel(false)
        if (!mitDateien(e) || terminal) return
        e.preventDefault()
        dispatchEvent(new CustomEvent('claude-dateien', { detail: [...e.dataTransfer.files] }))
      }}>
      <div className="klappe"><div className="inhalt">{terminal ? <Terminal /> : <Verlauf />}</div></div>
      {terminal
        ? <div className="fuss"><button className="knopf" onClick={zumChat}><Symbol name="chat" />Zurück zum Chat</button><span className="fuellung" /><Breite breit={breit} /></div>
        : <><Eingabe anhaenge={anhaenge} setAnhaenge={setAnhaenge} />{gross && <Fuss />}</>}
    </aside>
  )
}
