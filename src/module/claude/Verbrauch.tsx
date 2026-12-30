// Was vom Abo noch übrig ist: ein kleiner Ring, nach einem Klick beide Limits genauer.
import { Klappmenue } from '../../gemeinsam/Klappmenue'
import { useClaude, verbrauchAuffrischen } from './chat'
import type { Verbrauch as Limit } from './verlauf'

const NAMEN = { fenster: '5-Stunden-Limit', woche: 'Wochenlimit' }
const KNAPP = 75, SEHR_KNAPP = 90
const stufe = (v: Limit) => (v.prozent >= SEHR_KNAPP ? 'leer-fast' : v.prozent >= KNAPP ? 'knapp' : '')

/** „in 4 Std. 28 Min.“ */
function dauer(bis: number) {
  const min = Math.max(0, Math.round((bis - Date.now()) / 60_000)), std = Math.floor(min / 60), tage = Math.floor(std / 24)
  if (!min) return 'jetzt'
  if (tage) return `in ${tage} ${tage === 1 ? 'Tag' : 'Tagen'} ${std % 24} Std.`
  return std ? `in ${std} Std. ${min % 60} Min.` : `in ${min} Min.`
}
const uhrzeit = (ms: number) => new Date(ms).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function Genauer() {
  const alle = useClaude((s) => s.verbrauch)
  return (
    <div className="limits">
      <b>Noch übrig in deinem Abo</b>
      {alle.map((v) => (
        <div key={v.art} className={`limit ${stufe(v)}`}>
          <span>{NAMEN[v.art]}</span><strong>{100 - v.prozent} %</strong>
          <span className="spur"><i style={{ width: `${100 - v.prozent}%` }} /></span>
          {v.bis && <small>Wieder voll {dauer(v.bis)}<span>{uhrzeit(v.bis)}</span></small>}
        </div>
      ))}
    </div>
  )
}

export function Verbrauch() {
  const alle = useClaude((s) => s.verbrauch)
  const woche = alle.find((v) => v.art === 'woche'), fenster = alle.find((v) => v.art === 'fenster')
  // Die Woche steht nur da, wenn sie knapper ist und zu Ende geht.
  const v = woche && (!fenster || (woche.prozent >= KNAPP && woche.prozent > fenster.prozent)) ? woche : fenster
  if (!v) return null
  const rest = 100 - v.prozent
  return (
    <Klappmenue lage="oben rechts" className={`knopf uebrig ${stufe(v)}`} title="Was von deinem Abo noch übrig ist" aria-label={`${NAMEN[v.art]}: ${rest} % übrig`} beimOeffnen={verbrauchAuffrischen} inhalt={<Genauer />}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle className="spur" cx="8" cy="8" r="6" />
        {rest > 0 && <circle className="rest" cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${rest} 100`} transform="rotate(-90 8 8)" />}
      </svg>
      {v.art === 'woche' && 'Woche '}{rest} %
    </Klappmenue>
  )
}
