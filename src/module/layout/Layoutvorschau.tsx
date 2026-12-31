import { Blaetter } from '../pdf/Blaetter'
import type { Vorschau } from './vorschau'

/** Das gesetzte Layout mit Beispieltext, darunter Fehler. */
export function Layoutvorschau({ stand, leer, beheben }: { stand: Vorschau; leer: string; beheben?: (fehler: string) => void }) {
  return (
    <section className="karte layoutvorschau" aria-label="Vorschau">
      <div className="kopfzeile"><h2>Vorschau</h2>{stand.laeuft && <span className="setzt" role="status"><i className="kreis" />Wird gesetzt …</span>}</div>
      <div className="bild">
        {stand.pdf ? <Blaetter pdf={stand.pdf} className={stand.laeuft ? 'alt' : ''} /> : <p className="leerstand">{stand.hinweis || (stand.laeuft ? '' : stand.fehler.length ? 'LaTeX konnte die Vorlage nicht setzen.' : leer)}</p>}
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
