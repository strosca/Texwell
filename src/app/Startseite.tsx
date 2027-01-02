// Erste Seite nach dem Start: zuletzt geöffnete Projekte mit Vorschau, neues Projekt, Vorlagen.
import { useEffect, useState } from 'react'
import { fragen } from '../gemeinsam/Frage'
import { Klappmenue } from '../gemeinsam/Klappmenue'
import { melden } from '../gemeinsam/meldung'
import { ordnername } from '../gemeinsam/ordnername'
import { Logo, Symbol } from '../gemeinsam/Symbol'
import { Allgemein } from '../module/einstellungen/Allgemein'
import { Layouts } from '../module/layout/Layouts'
import { NeuesProjekt, neuesProjekt } from '../module/layout/NeuesProjekt'
import { einstellungenAuffrischen, projektOeffnen, projektVergessen, projektWaehlen, useProjekt } from '../module/projekt/projekt'
import { Projektvorschau } from '../module/uebersicht/Projektvorschau'
import { zipOeffnen } from '../module/vorlagen/vorlagen'
import { wordOeffnen } from '../module/word/word'
import { Fensterleiste } from './Fensterleiste'

const ordnerDavor = (pfad: string) => pfad.replace(/[\\/][^\\/]+[\\/]?$/, '')

function Zuletzt({ wahl, waehlen }: { wahl: string; waehlen: (pfad: string) => void }) {
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  // Allein kommt die Anleitung sofort wieder, sonst wäre die Liste leer.
  const anleitung = useProjekt((s) => s.einstellungen.anleitung)
  const loeschen = (p: string) => fragen({ titel: 'Aus der Liste entfernen?', text: `„${ordnername(p)}“ verschwindet nur aus dieser Liste. Der Ordner bleibt, wo er ist.`, ja: 'Entfernen', tun: () => projektVergessen(p) })
  return (
    <section className="karte zuletzt" aria-label="Zuletzt geöffnet">
      <h2>Zuletzt geöffnet</h2>
      <div className="eintraege">
        {zuletzt.map((p) => (
          <div className="eintrag" key={p}>
            <button title={`${p}\nDoppelklick öffnet`} aria-pressed={p === wahl} onClick={() => waehlen(p)} onDoubleClick={() => void projektOeffnen(p).catch(melden)}><b>{ordnername(p)}</b><small>{ordnerDavor(p)}</small></button>
            {(zuletzt.length > 1 || p !== anleitung) && <button className="knopf" title="Aus der Liste entfernen" aria-label={`${ordnername(p)} aus der Liste entfernen`} onClick={() => loeschen(p)}><Symbol name="zu" groesse={12} /></button>}
          </div>
        ))}
      </div>
    </section>
  )
}

type Ansicht = { art: 'start' | 'einstellungen' | 'layouts' } | { art: 'neu'; name: string; ordner: string; layout?: string }

export function Startseite() {
  const [ansicht, setAnsicht] = useState<Ansicht>({ art: 'start' })
  // Inzwischen gelöschte Projekte sollen hier nicht mehr stehen.
  useEffect(() => void einstellungenAuffrischen().catch(() => {}), [])
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  const [wahl, setWahl] = useState('')
  const gewaehlt = zuletzt.includes(wahl) ? wahl : zuletzt[0]
  const start = () => setAnsicht({ art: 'start' })
  const neu = (layout?: string) => void neuesProjekt((name, ordner) => setAnsicht({ art: 'neu', name, ordner, layout })).catch(melden)
  const einstellen = ansicht.art === 'einstellungen'
  return (
    <>
    <Fensterleiste>
      {(einstellen || ansicht.art === 'start') && <button className="knopf" onClick={() => setAnsicht({ art: einstellen ? 'start' : 'einstellungen' })}><Symbol name={einstellen ? 'zu' : 'regler'} />{einstellen ? 'Schließen' : 'Einstellungen'}</button>}
    </Fensterleiste>
    <main className={`start ${ansicht.art === 'neu' || ansicht.art === 'layouts' ? 'breit' : ''}`}>
      {ansicht.art === 'neu' ? <NeuesProjekt name={ansicht.name} ordner={ansicht.ordner} layout={ansicht.layout} zurueck={start} />
        : ansicht.art === 'layouts' ? <Layouts zurueck={start} projektDamit={neu} />
        : <>
          <header>
            <Logo groesse={40} /><h1>Texwell</h1>
            {!einstellen && <div className="wege">
              <button className="knopf haupt" onClick={() => neu()}><Symbol name="neu" />Neues Projekt</button>
              <button className="knopf zweit" onClick={() => void projektWaehlen()}><Symbol name="ordner" />Ordner öffnen</button>
              <Klappmenue className="knopf zweit" title="Aus einer vorhandenen Datei ein Projekt machen" eintraege={[
                { name: 'ZIP-Datei', hinweis: 'Zum Beispiel ein Export aus Overleaf', tun: () => void zipOeffnen().catch(melden) },
                { name: 'Word-Datei', hinweis: 'Wird zu einem LaTeX-Projekt mit Bildern', tun: () => void wordOeffnen().catch(melden) },
              ]}><Symbol name="laden" />Importieren<Symbol name="klappe" groesse={11} /></Klappmenue>
              <button className="knopf zweit" title="Aussehen neuer Projekte" onClick={() => setAnsicht({ art: 'layouts' })}><Symbol name="gliederung" />Vorlagen</button>
            </div>}
          </header>
          {einstellen ? <div className="einstellungen"><Allgemein /></div>
            : gewaehlt ? <div className="spalten"><Zuletzt wahl={gewaehlt} waehlen={setWahl} /><Projektvorschau key={gewaehlt} pfad={gewaehlt} /></div>
            : <p className="leise">Noch kein Projekt geöffnet. Leg ein neues an oder öffne einen Ordner.</p>}
        </>}
    </main>
    </>
  )
}
