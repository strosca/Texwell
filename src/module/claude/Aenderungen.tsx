// Unter einer Antwort: welche Dateien Claude geändert hat, mit Vergleich und Zurücksetzen.
import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { standZeigen } from '../historie/historie'
import { Vergleich } from '../historie/Vergleich'
import { useProjekt } from '../projekt/projekt'
import { useClaude, zeigen } from './chat'
import { useRuecknahme, zuruecksetzen } from './sicherung'
import type { Eintrag } from './verlauf'

type Aenderungen = Extract<Eintrag, { art: 'aenderungen' }>
type Datei = Aenderungen['dateien'][number]
const ART = { neu: 'neu', geaendert: 'geändert', weg: 'gelöscht' }

export function Gesichert({ stand }: { stand: number }) {
  return (
    <button className="gesichert" title="In der Historie zeigen" onClick={() => { zeigen(false); standZeigen(stand) }}>
      <Symbol name="haken" groesse={12} />Stand vor der Bearbeitung in der Historie gesichert
    </button>
  )
}

function Fassungen({ a, d }: { a: Aenderungen; d: Datei }) {
  const [paar, setPaar] = useState<{ alt: Uint8Array | null; neu: Uint8Array | null } | null>(null)
  const [fehler, setFehler] = useState('')
  useEffect(() => {
    let weg = false
    const projekt = useProjekt.getState().projekt!.pfad
    Promise.all([d.art === 'neu' ? null : rust.historieRoh(projekt, a.vorher, d.pfad), d.art === 'weg' ? null : rust.historieRoh(projekt, a.nachher, d.pfad)])
      .then(([alt, neu]) => weg || setPaar({ alt, neu }), (e) => weg || setFehler(String(e)))
    return () => { weg = true }
  }, [])
  if (fehler) return <p className="nichts">{fehler}</p>
  return paar && <Vergleich pfad={d.pfad} alt={{ titel: 'Vorher', inhalt: paar.alt }} neu={{ titel: 'Nachher', inhalt: paar.neu }} />
}

export function Geaendert({ a }: { a: Aenderungen }) {
  const [offen, setOffen] = useState('')
  const arbeitet = useClaude((s) => s.laeuft), laeuft = useRuecknahme((s) => s.laeuft)
  const da = a.dateien.filter((d) => !d.zurueck).map((d) => d.pfad)
  const los = (pfade: string[]) => void zuruecksetzen(a, pfade).catch(melden)
  const gesperrt = arbeitet || laeuft
  return (
    <section className="geaendertes" aria-label="Geänderte Dateien">
      <div className="obenauf">
        <b>{a.dateien.length} {a.dateien.length === 1 ? 'Datei' : 'Dateien'} geändert</b>
        <span className="fuellung" />
        {da.length > 0 && a.dateien.length > 1 && <button className="knopf" disabled={gesperrt} title="Alle diese Dateien wie vor dieser Nachricht. Der jetzige Stand wird vorher gesichert." onClick={() => los(da)}>Alles zurücksetzen</button>}
      </div>
      {a.dateien.map((d) => (
        <div key={d.pfad} className={d.zurueck ? 'erledigt' : ''}>
          <div className="dateizeile">
            <button className="name" aria-expanded={offen === d.pfad} title={`${d.pfad}: vorher und nachher vergleichen`} onClick={() => setOffen(offen === d.pfad ? '' : d.pfad)}>
              <Symbol name="klappe" groesse={11} className={offen === d.pfad ? '' : 'zu-klappe'} /><span>{d.pfad}</span><small>{ART[d.art]}{d.auchDu && ', auch von dir'}</small>
            </button>
            {d.zurueck ? <small>zurückgesetzt</small> : <button className="knopf" disabled={gesperrt} title="Wie vor dieser Nachricht. Der jetzige Stand wird vorher gesichert." onClick={() => los([d.pfad])}>Zurücksetzen</button>}
          </div>
          {offen === d.pfad && <Fassungen a={a} d={d} />}
        </div>
      ))}
    </section>
  )
}
