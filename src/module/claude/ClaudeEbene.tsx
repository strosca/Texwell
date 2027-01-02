// Claude oben rechts über der App: zuerst nur eine Eingabezeile, nach dem Absenden der ganze Chat.
// Ausblenden versteckt nur. Die Sitzung läuft in chat.ts weiter.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useClaudeSlot } from '../../app/anordnung'
import { Klappmenue } from '../../gemeinsam/Klappmenue'
import { ClaudeZeichen, Symbol } from '../../gemeinsam/Symbol'
import { melden } from '../../gemeinsam/meldung'
import { hatMarken } from '../privat/marken'
import { durchsehen } from '../privat/privat'
import { useProjekt } from '../projekt/projekt'
import { Geaendert, Gesichert } from './Aenderungen'
import { Aenderung, Rueckfrage } from './Anfragen'
import type { Anhang } from './anhang'
import { andocken, loesen, modellWaehlen, modusWaehlen, neueUnterhaltung, anmelden, useClaude, zeigen } from './chat'
import { huelle } from './ClaudeSlot'
import { Eingabe } from './Eingabe'
import { groesse, groesseSetzen, platz, SCHMAL, useGroesse, useTiefe, zielhoehe } from './groesse'
import { Markdown } from './Markdown'
import { Verbrauch } from './Verbrauch'
import { beschreiben, type Eintrag } from './verlauf'

const MODI: Record<string, string> = { default: 'Fragt vor Änderungen', acceptEdits: 'Ändert Dateien selbst', plan: 'Plant nur', auto: 'Entscheidet selbst' }
const ANDERE: Record<string, string> = { bypassPermissions: 'Darf alles ohne Rückfrage', dontAsk: 'Lehnt Rückfragen ab' }

function AndockKnopf() {
  const angedockt = useClaudeSlot((s) => s.da)
  return angedockt
    ? <button className="knopf" title="Vom Rand lösen, Claude liegt dann wieder über der App" aria-label="Claude lösen" onClick={loesen}><Symbol name="ebene" /></button>
    : <button className="knopf" title="Als Reiter andocken" aria-label="Claude andocken" onClick={andocken}><Symbol name="seitlich" /></button>
}

export function ClaudeKnopf() {
  const { offen, laeuft, neues, anfragen } = useClaude()
  const wartet = anfragen.length > 0
  return (
    <button className={`knopf claude-knopf ${laeuft ? 'laeuft' : ''}`} aria-expanded={offen} title="Claude ein- oder ausblenden (Strg+K)" onClick={() => zeigen()}>
      <ClaudeZeichen /><span className="wort">Claude</span>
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

function Beitrag({ e, erklaeren }: { e: Eintrag; erklaeren: boolean }) {
  switch (e.art) {
    case 'text': return <><Markdown text={e.text} />{erklaeren && <p className="nur-du"><Symbol name="verborgen" groesse={12} /> Farbiges siehst nur du. Claude kennt nur den Platzhalter davor.</p>}</>
    case 'werkzeug': return <Werkzeug e={e} />
    case 'hinweis': return <p className="hinweis">{e.text}{e.anmelden && <button className="knopf zweit" onClick={anmelden}>Anmelden</button>}</p>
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
  /** Wer weiter oben liest, bleibt dort, auch wenn Claude an- oder abgedockt wird oder die Breite sich ändert. */
  const anker = useRef<{ beitrag: HTMLElement; versatz: number } | null>(null)
  const letzter = eintraege.at(-1)
  // Einmal erklären genügt.
  const erste = eintraege.findIndex((e) => e.art === 'text' && !e.offen && hatMarken(e.text))
  useLayoutEffect(() => {
    const l = liste.current!
    if (letzter?.art === 'nutzer') unten.current = true
    if (unten.current) l.scrollTop = l.scrollHeight - zielhoehe(l)
  }, [eintraege, anfragen, laeuft])
  useEffect(() => {
    const l = liste.current!
    // Beim Ausfahren steht der Text still und wird nur aufgedeckt, deshalb zählt die Zielhöhe.
    const o = new ResizeObserver(() => {
      if (!l.clientHeight) return
      if (unten.current) l.scrollTop = l.scrollHeight - zielhoehe(l)
      else if (anker.current?.beitrag.isConnected) l.scrollTop = anker.current.beitrag.offsetTop + anker.current.versatz
    })
    o.observe(l)
    o.observe(l.firstElementChild!)
    return () => o.disconnect()
  }, [])
  const schreibt = letzter?.art === 'text' && letzter.offen && letzter.text
  return (
    <div className="verlauf" ref={liste} role="log" aria-label="Unterhaltung mit Claude" tabIndex={-1}
      onScroll={(e) => {
        const l = e.currentTarget
        if (!l.clientHeight) return
        unten.current = l.scrollHeight - l.scrollTop - zielhoehe(l) < 40
        const beitrag = [...l.firstElementChild!.children].find((b): b is HTMLElement => b instanceof HTMLElement && b.offsetTop + b.offsetHeight > l.scrollTop)
        anker.current = beitrag ? { beitrag, versatz: l.scrollTop - beitrag.offsetTop } : null
      }}>
      <div className="beitraege">
      {eintraege.map((e, i) => <Beitrag key={i} e={e} erklaeren={i === erste} />)}
      {anfragen.map((a) => <Rueckfrage key={a.id} a={a} />)}
      {laeuft && !anfragen.length && !schreibt && <p className="arbeitet" role="status">Claude arbeitet <i /><i /><i /></p>}
      </div>
    </div>
  )
}

/** „claude-opus-5-6-20260101“ wird zu „Opus 5.6“. */
const modellname = (id: string) => {
  const [, name, gross, klein] = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(id) ?? []
  return name ? `${name[0]!.toUpperCase()}${name.slice(1)} ${gross}${klein ? `.${klein}` : ''}` : id
}

function Fuss() {
  const { modus, modelle, modell, wunschmodell } = useClaude()
  const modi = Object.entries(modus in MODI ? MODI : { ...MODI, [modus]: ANDERE[modus] ?? modus })
    .map(([id, name]) => ({ name, tun: () => modusWaehlen(id), gewaehlt: id === modus }))
  const wahl = wunschmodell || 'default'
  const aktiv = wahl === 'default' ? modellname(modell) || 'Standardmodell' : modelle.find((m) => m.value === wahl)?.displayName ?? wahl
  return (
    <div className="fuss">
      <Klappmenue lage="oben links" className="knopf" title="Anhängen, neue Unterhaltung, private Angaben" aria-label="Mehr" eintraege={[
        { name: 'Bild oder Dokument anhängen', tun: () => document.querySelector<HTMLInputElement>('.claude-ebene .eingabe input[type=file]')?.click() },
        { name: 'Neue Unterhaltung', tun: neueUnterhaltung },
        { name: 'Was Claude nicht sieht', tun: () => void durchsehen('ansehen').catch(melden) },
      ]}><Symbol name="neu" /></Klappmenue>
      {modelle.length > 0 && (
        <Klappmenue lage="oben links" className="knopf modell" title="Modell wechseln" aria-label={`Modell: ${aktiv}`} eintraege={modelle.map((m) => ({
          name: m.value === 'default' ? 'Standardmodell' : m.displayName, hinweis: m.description, tun: () => modellWaehlen(m.value === 'default' ? '' : m.value), gewaehlt: m.value === wahl,
        }))}>{aktiv}</Klappmenue>
      )}
      <Klappmenue lage="oben links" className="knopf" title="Was Claude darf" eintraege={modi}>{MODI[modus] ?? ANDERE[modus] ?? modus}<Symbol name="klappe" groesse={11} /></Klappmenue>
      <span className="fuellung" />
      <Verbrauch />
      <AndockKnopf />
    </div>
  )
}

/** Rand zum Ziehen: links die Breite, unten die Tiefe, in der Ecke beides. Doppelklick stellt zurück. */
function Griff({ wo }: { wo: 'links' | 'unten' | 'ecke' }) {
  const setzen = (e: HTMLElement, breite: number, tiefe: number) =>
    groesseSetzen({ ...(wo !== 'unten' && { breite }), ...(wo !== 'links' && { tiefe: Math.min(tiefe, platz(e)) }) })
  const jetzt = (e: HTMLElement) => [e.offsetWidth, e.querySelector<HTMLElement>('.klappe')!.offsetHeight] as const
  return (
    <div className={`griff ${wo}`} role="separator" tabIndex={wo === 'ecke' ? -1 : 0} aria-orientation={wo === 'unten' ? 'horizontal' : 'vertical'} aria-label={{ links: 'Breite ändern', unten: 'Tiefe ändern', ecke: 'Größe ändern' }[wo]}
      onDoubleClick={() => groesseSetzen({ ...(wo !== 'unten' && { breite: SCHMAL }), ...(wo !== 'links' && { tiefe: null }) })}
      onKeyDown={(k) => {
        const [x, y] = { ArrowLeft: [20, 0], ArrowRight: [-20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[k.key] ?? [0, 0]
        if (wo === 'unten' ? !y : !x) return
        k.preventDefault()
        const e = k.currentTarget.parentElement!
        setzen(e, groesse().breite + x!, zielhoehe(e.querySelector('.inhalt')!) + y!)
      }}
      onPointerDown={(p) => {
        if (p.button !== 0) return
        p.preventDefault()
        const griff = p.currentTarget, e = griff.parentElement!, [b, t] = jetzt(e), { clientX: x, clientY: y } = p
        griff.setPointerCapture(p.pointerId)
        e.classList.add('zieht')
        const ziehen = (q: PointerEvent) => setzen(e, b + x - q.clientX, t + q.clientY - y)
        griff.addEventListener('pointermove', ziehen)
        griff.addEventListener('lostpointercapture', () => { griff.removeEventListener('pointermove', ziehen); e.classList.remove('zieht') }, { once: true })
      }} />
  )
}

export function ClaudeEbene() {
  const { breite } = useGroesse()
  const { offen, eintraege, anfragen } = useClaude()
  const [anhaenge, setAnhaenge] = useState<Anhang[]>([])
  const [ziel, setZiel] = useState(false)
  const ebene = useRef<HTMLElement>(null)
  const angedockt = useClaudeSlot((s) => s.da)
  const ablage = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (!angedockt) ablage.current!.append(huelle) }, [angedockt])
  const gross = angedockt || eintraege.length > 0 || anfragen.length > 0
  useTiefe(ebene, gross, angedockt)

  useEffect(() => {
    const dazu = (e: Event) => setAnhaenge((alle) => [...alle, (e as CustomEvent<Anhang>).detail])
    addEventListener('claude-anhang', dazu)
    return () => removeEventListener('claude-anhang', dazu)
  }, [])
  useEffect(() => {
    if (!offen || angedockt) return
    const daneben = (e: PointerEvent) => {
      const wo = e.target as Element
      if (!ebene.current?.contains(wo) && !wo.closest?.('.claude-knopf, dialog, .menue')) zeigen(false)
    }
    // Ein offener Dialog schließt sich zuerst selbst.
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open], .menue') && zeigen(false)
    addEventListener('pointerdown', daneben, true)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('pointerdown', daneben, true)
      removeEventListener('keydown', taste)
    }
  }, [offen, angedockt])

  const mitDateien = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')
  const inhalt = (
    <aside ref={ebene} className={`claude-ebene ${gross ? 'gross' : ''} ${ziel ? 'ziel' : ''} ${angedockt ? 'angedockt' : ''}`} data-offen={offen || angedockt} inert={!offen && !angedockt} aria-label="Claude" style={{ '--breite': `${breite}px` } as React.CSSProperties}
      onDragOver={(e) => { if (mitDateien(e)) { e.preventDefault(); setZiel(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setZiel(false) }}
      onDrop={(e) => {
        setZiel(false)
        if (!mitDateien(e)) return
        e.preventDefault()
        dispatchEvent(new CustomEvent('claude-dateien', { detail: [...e.dataTransfer.files] }))
      }}>
      <div className="klappe"><div className="inhalt"><Verlauf /></div></div>
      <Eingabe anhaenge={anhaenge} setAnhaenge={setAnhaenge} knopf={!gross && <AndockKnopf />} />{gross && <Fuss />}
      {!angedockt && <><Griff wo="links" /><Griff wo="unten" /><Griff wo="ecke" /></>}
    </aside>
  )
  return <div className="claude-ablage" ref={ablage}>{createPortal(inhalt, huelle)}</div>
}
