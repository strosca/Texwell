import { useEffect, useState } from 'react'
import { Blaetter } from '../pdf/Blaetter'
import type { Markierung } from './GeruestTeil'
import type { Vorschau } from './vorschau'

/** Das gesetzte Layout mit Beispieltext, darunter Fehler. */
export function Layoutvorschau({ stand, leer, beheben, markiert }: { stand: Vorschau; markiert?: Markierung | null; leer: string; beheben?: (fehler: string) => void }) {
  const [fehlt, setFehlt] = useState(false)
  useEffect(() => { if (!markiert) setFehlt(false) }, [markiert])
  return (
    <section className="karte layoutvorschau" aria-label="Vorschau">
      <div className="kopfzeile"><h2>Vorschau</h2>{stand.laeuft ? <span className="setzt" role="status"><i className="kreis" />Wird gesetzt</span> : markiert && fehlt && <span className="setzt" role="status">Im PDF nicht zu sehen</span>}</div>
      <div className="bild">
        {stand.pdf ? <Blaetter pdf={stand.pdf} markiert={markiert} gefunden={(da) => setFehlt(!da)} className={stand.laeuft ? 'alt' : ''} /> : <p className="leerstand">{stand.hinweis || (stand.laeuft ? '' : stand.fehler.length ? 'LaTeX konnte die Vorlage nicht setzen.' : leer)}</p>}
      </div>
      {stand.fehler.length > 0 && !stand.laeuft && (
        <div className="layoutfehler" role="alert">
          <ul>{stand.fehler.slice(0, 4).map((f) => <li key={f}>{f}</li>)}</ul>
          {beheben && <button type="button" className="knopf zweit" onClick={() => beheben(stand.fehler.slice(0, 4).join('\n'))}>An Claude</button>}
        </div>
      )}
    </section>
  )
}
