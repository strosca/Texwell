import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { Symbol } from '../../gemeinsam/Symbol'
import type { Spracheinstellungen as Werte } from '../../gemeinsam/rust'
import { projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'
import { einrichtenFragen, spracheEinstellen, spracheErkannt, spracheinstellungen, useSprache, wortMerken } from './sprache'
import { SPRACHEN, type Sprachwahl } from './text'

const NAMEN: Record<string, string> = { ...SPRACHEN, aus: 'nicht prüfen' }

export function Spracheinstellungen() {
  useProjekt((s) => s.einstellungen)
  const baum = useProjekt((s) => s.baum)
  const { da, einrichten } = useSprache()
  const e = spracheinstellungen(), p = projekteinstellungen()
  const [erkannt, setErkannt] = useState<Sprachwahl | null>(null)
  const [wort, setWort] = useState('')
  useEffect(() => {
    let weg = false
    void spracheErkannt().then((s) => { if (!weg) setErkannt(s) }, () => {})
    return () => { weg = true }
  }, [baum])
  const setzen = (werte: Partial<Werte>) => void spracheEinstellen(werte).catch(melden)
  return (
    <section>
      <h2>Rechtschreibung und Grammatik</h2>
      {da === false && <p>Die Prüfung ist noch nicht geladen. <button className="knopf zweit" disabled={einrichten} onClick={einrichtenFragen}>Laden</button></p>}
      <label>
        <span>Beim Schreiben prüfen<small>Läuft nur auf deinem PC. Geprüft werden die offenen Dateien.</small></span>
        <input type="checkbox" checked={e.an} onChange={() => setzen({ an: !e.an })} />
      </label>
      <label>
        <span>Auch Stil prüfen<small>Meldet zusätzlich Geschmacksfragen, etwa Wiederholungen und empfohlene Schreibweisen.</small></span>
        <input type="checkbox" checked={e.streng} disabled={!e.an} onChange={() => setzen({ streng: !e.streng })} />
      </label>
      <label>
        <span>Sprache dieses Projekts<small>Automatisch heißt: wie bei babel in der Hauptdatei. Mit \foreignlanguage markierte Stellen werden in ihrer Sprache geprüft.</small></span>
        <select value={p.sprache ?? ''} disabled={!e.an} onChange={(ev) => void projekteinstellungenMerken({ sprache: ev.target.value || null }).catch(melden)}>
          <option value="">Automatisch{erkannt ? ` (${NAMEN[erkannt]})` : ''}</option>
          {Object.entries(SPRACHEN).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          <option value="aus">Hier nicht prüfen</option>
        </select>
      </label>
      <h3>Wörterbuch</h3>
      <p><small>Gilt für alle Projekte und Sprachen.</small></p>
      <form className="wortfeld" onSubmit={(ev) => { ev.preventDefault(); if (wort.trim()) void wortMerken(wort.trim()).catch(melden); setWort('') }}>
        <input value={wort} aria-label="Neues Wort" placeholder="Neues Wort" onChange={(ev) => setWort(ev.target.value)} />
        <button className="knopf zweit" disabled={!wort.trim()}>Hinzufügen</button>
      </form>
      <div className="woerter">
        {e.woerterbuch.map((w) => <button key={w} className="wort" title={`„${w}“ entfernen`} aria-label={`${w} entfernen`} onClick={() => setzen({ woerterbuch: e.woerterbuch.filter((x) => x !== w) })}>{w}<Symbol name="zu" groesse={10} /></button>)}
      </div>
      {e.ignoriert.length > 0 && <h3>Ignorierte Stellen</h3>}
      {e.ignoriert.map((s, i) => (
        <div key={i} className="regel"><span>{s.davor} <b>{s.stelle}</b> {s.danach}</span><button className="knopf zweit" onClick={() => setzen({ ignoriert: e.ignoriert.filter((x) => x !== s) })}>Wieder melden</button></div>
      ))}
      {e.regeln.length > 0 && <h3>Abgeschaltete Regeln</h3>}
      {e.regeln.map((r) => (
        <div key={r.id} className="regel"><span>{r.text}<small>{r.id}</small></span><button className="knopf zweit" onClick={() => setzen({ regeln: e.regeln.filter((x) => x.id !== r.id) })}>Einschalten</button></div>
      ))}
    </section>
  )
}
