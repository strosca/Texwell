import { useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { ClaudeZeichen, Symbol } from '../../gemeinsam/Symbol'
import { fehlerAnClaude } from '../claude/einfuegen'
import { springen } from '../editor/springen'
import { kompilieren, trotzdemZeigen, useKompilieren } from './kompilieren'

const zahl = (n: number, eins: string, viele: string) => (n ? `${n} ${n === 1 ? eins : viele}` : '')
export function zusammenfassung(probleme: { art: string }[]) {
  const n = (art: string) => probleme.filter((p) => p.art === art).length
  return [zahl(n('fehler'), 'Fehler', 'Fehler'), zahl(n('klein'), 'kleiner Fehler', 'kleine Fehler'), zahl(n('warnung'), 'Warnung', 'Warnungen'), zahl(n('hinweis'), 'Hinweis', 'Hinweise')].filter(Boolean).join(', ')
}

export function Probleme() {
  const { resultat, probleme, problemeOffen: offen, fehler, laeuft } = useKompilieren()
  const [protokoll, setProtokoll] = useState(false)
  if (!offen || (!resultat && !fehler)) return null
  const schlecht = !!fehler || resultat?.art === 'fehler'
  const wichtig = probleme.filter((p) => p.art === 'fehler' || p.art === 'klein'), gemeint = wichtig.length ? wichtig : probleme.filter((p) => p.art === 'warnung')
  return (
    <section className="probleme" aria-label="Fehler und Warnungen">
      <div className="kopfzeile">
        <b className={schlecht ? 'schlecht' : ''}>{fehler ? 'Nicht kompiliert' : zusammenfassung(probleme) || (schlecht ? 'Kompilieren fehlgeschlagen' : 'Keine Fehler')}</b>
        <span className="fuellung" />
        {gemeint.length > 1 && <button className="knopf" title="Legt sie ins Eingabefeld von Claude" onClick={() => fehlerAnClaude(gemeint)}><ClaudeZeichen groesse={13} />Alle {wichtig.length ? 'Fehler' : 'Warnungen'} an Claude</button>}
        <button className="knopf" aria-label="Liste ausblenden" title="Liste ausblenden" onClick={() => useKompilieren.setState({ problemeOffen: false })}><Symbol name="zu" groesse={12} /></button>
      </div>
        <div className="inhalt">
          {(fehler || resultat?.hinweis) && <p className="erklaerung">{fehler || resultat?.hinweis}</p>}
          {!schlecht && probleme.some((p) => p.art === 'klein') && <p className="erklaerung">Das PDF ist aktuell. Über kleine Fehler ist LaTeX hinweggegangen, an diesen Stellen kann etwas fehlen.</p>}
          {probleme.map((p, i) => (
            <div key={i} className="problemzeile">
            <button className={`problem ${p.art}`} disabled={!p.pfad} title={p.original} onClick={() => p.pfad && void springen(p.pfad, p.zeile ?? 1, p.von, p.bis).catch(melden)}>
              <span className="marke" aria-label={p.art} />
              <span className="satz">{p.text}</span>
              {p.pfad && <small>{p.pfad.split('/').pop()}{p.zeile ? `, Zeile ${p.zeile}` : ''}</small>}
            </button>
            <button className="knopf" title="Legt die Meldung ins Eingabefeld von Claude" aria-label="An Claude" onClick={() => fehlerAnClaude([p])}><ClaudeZeichen groesse={13} /></button>
            </div>
          ))}
          <div className="knoepfe">
            {resultat?.pdfTrotzdem && <button className="knopf zweit" onClick={() => void trotzdemZeigen().catch(melden)}>PDF trotz Fehlern zeigen</button>}
            <button className="knopf zweit" disabled={laeuft} title="Löscht alle Hilfsdateien und beginnt von vorn" onClick={() => void kompilieren({ neu: true })}>Neu aufbauen</button>
            {resultat?.log && <button className="knopf zweit" aria-expanded={protokoll} onClick={() => setProtokoll(!protokoll)}>Volles Protokoll</button>}
          </div>
          {protokoll && <pre className="protokoll" tabIndex={0}>{resultat?.log}{resultat?.literatur && `\n\n--- Literatur ---\n${resultat.literatur}`}</pre>}
        </div>
    </section>
  )
}
