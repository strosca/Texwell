// Rückfragen von Claude: Darf es etwas tun, und Fragen mit Antworten zur Auswahl.
import { useState } from 'react'
import { useProjekt } from '../projekt/projekt'
import { beantworten, verweigern, zustimmen } from './chat'
import { Markdown } from './Markdown'
import { beschreiben, vergleich, type Anfrage, type Frage } from './verlauf'

export function Aenderung({ eingabe }: { eingabe: Record<string, unknown> }) {
  const zeilen = vergleich(eingabe)
  const sichtbar = zeilen.slice(0, 200)
  return (
    <pre className="aenderung">
      {sichtbar.map((z, i) => <span key={i} className={z.art}>{z.art === 'weg' ? '− ' : z.art === 'neu' ? '+ ' : '  '}{z.text}{'\n'}</span>)}
      {zeilen.length > sichtbar.length && `… und ${zeilen.length - sichtbar.length} weitere Zeilen`}
    </pre>
  )
}

const AENDERT = ['Edit', 'MultiEdit', 'Write']

function Freigabe({ a }: { a: Anfrage }) {
  const projekt = useProjekt((s) => s.projekt?.pfad ?? '')
  const { tut, was } = beschreiben(a.name, a.eingabe, projekt)
  const plan = a.name === 'ExitPlanMode'
  return (
    <section className="anfrage" aria-label="Claude braucht dein Okay">
      <b>{plan ? 'Soll Claude diesen Plan umsetzen?' : AENDERT.includes(a.name) ? `Darf Claude ${was} ändern?` : `Darf Claude das? ${tut}`}</b>
      {plan ? <Markdown text={String(a.eingabe.plan ?? '')} />
        : AENDERT.includes(a.name) ? <Aenderung eingabe={a.eingabe} />
        : <pre className="aenderung">{was || JSON.stringify(a.eingabe, null, 2)}</pre>}
      <div className="knoepfe">
        <button className="knopf" onClick={() => verweigern(a)}>Nein</button>
        {a.vorschlaege.length > 0 && <button className="knopf zweit" title="Fragt bis zum Ende dieser Sitzung nicht mehr nach Ähnlichem" onClick={() => zustimmen(a, true)}>Immer erlauben</button>}
        <button className="knopf haupt" onClick={() => zustimmen(a)}>Ja</button>
      </div>
    </section>
  )
}

function Auswahl({ a }: { a: Anfrage }) {
  const fragen = (a.eingabe.questions as Frage[] | undefined) ?? []
  const [wahl, setWahl] = useState<Record<string, string[]>>({})
  const [eigenes, setEigenes] = useState<Record<string, string>>({})
  const antwort = (f: Frage) => [...(wahl[f.question] ?? []), eigenes[f.question]?.trim()].filter(Boolean).join(', ')
  const umschalten = (f: Frage, label: string) => {
    const da = wahl[f.question] ?? []
    setWahl({ ...wahl, [f.question]: f.multiSelect ? (da.includes(label) ? da.filter((l) => l !== label) : [...da, label]) : [label] })
    if (!f.multiSelect) setEigenes({ ...eigenes, [f.question]: '' })
  }
  return (
    <section className="anfrage" aria-label="Claude fragt dich">
      {fragen.map((f) => (
        <div key={f.question} role="group" aria-label={f.question}>
          <b>{f.question}</b>
          {f.options.map((o) => (
            <button key={o.label} className="wahl" aria-pressed={!!wahl[f.question]?.includes(o.label)} onClick={() => umschalten(f, o.label)}>
              {o.label}{o.description && <small>{o.description}</small>}
            </button>
          ))}
          <input placeholder="Eigene Antwort" aria-label={`Eigene Antwort: ${f.question}`} value={eigenes[f.question] ?? ''} onChange={(e) => {
            setEigenes({ ...eigenes, [f.question]: e.target.value })
            if (!f.multiSelect) setWahl({ ...wahl, [f.question]: [] })
          }} />
        </div>
      ))}
      <div className="knoepfe">
        <button className="knopf" onClick={() => verweigern(a)}>Nicht antworten</button>
        <button className="knopf haupt" disabled={!fragen.every(antwort)} onClick={() => beantworten(a, Object.fromEntries(fragen.map((f) => [f.question, antwort(f)])))}>Antworten</button>
      </div>
    </section>
  )
}

export const Rueckfrage = ({ a }: { a: Anfrage }) => (a.name === 'AskUserQuestion' ? <Auswahl a={a} /> : <Freigabe a={a} />)
