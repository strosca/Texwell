// Zeitleiste mit Ästen, daneben was sich geändert hat.
import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Aenderung, type Stand, type Uebersicht } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { useProjekt } from '../projekt/projekt'
import { graph } from './graph'
import { benennen, dateiZurueck, heisst, laden, standSichern, useHistorie, wann, zurueck, zuschauen } from './historie'
import { Vergleich, type Fassung } from './Vergleich'

const ZEILE = 48, SPUR = 16, RAND = 14
/** Steht für das, was gerade im Ordner liegt und noch in keinem Stand ist. */
const JETZT = -1
const ART = { neu: 'neu', geaendert: 'geändert', weg: 'gelöscht' }
const farbe = (spur: number) => `var(--ast-${spur % 5})`
const dateien = (n: number) => `${n} ${n === 1 ? 'Datei' : 'Dateien'}`

const kurz = (liste: Aenderung[]) => {
  const namen = liste.slice(0, 2).map((a) => a.pfad.split('/').pop())
  return namen.join(', ') + (liste.length > 2 ? ` und ${liste.length - 2} weitere` : '')
}

function Zeitleiste({ u, gewaehlt, waehlen }: { u: Uebersicht; gewaehlt: number; waehlen: (id: number) => void }) {
  const zeilen: { id: number; eltern: number | null; stand?: Stand }[] = [
    ...(u.jetzt.length ? [{ id: JETZT, eltern: u.kopf }] : []),
    ...u.staende.map((s) => ({ id: s.id, eltern: s.eltern, stand: s })),
  ]
  const { spuren, kanten, breite } = graph(zeilen, u.jetzt.length ? JETZT : u.kopf)
  const x = (spur: number) => RAND + spur * SPUR, y = (zeile: number) => zeile * ZEILE + ZEILE / 2
  const links = x(breite - 1) + RAND
  return (
    <div className="zeitleiste" role="listbox" aria-label="Stände">
      <svg width={links} height={zeilen.length * ZEILE} aria-hidden="true">
        {kanten.map((k) => (
          <path key={`${k.von}-${k.bis}`} style={{ stroke: farbe(k.spur) }} className={zeilen[k.von].id === JETZT ? 'offen' : ''}
            d={k.spur === k.ziel ? `M${x(k.spur)} ${y(k.von)}V${y(k.bis)}` : `M${x(k.spur)} ${y(k.von)}V${y(k.bis) - ZEILE * 0.75}C${x(k.spur)} ${y(k.bis) - ZEILE * 0.25} ${x(k.ziel)} ${y(k.bis) - ZEILE * 0.5} ${x(k.ziel)} ${y(k.bis)}`} />
        ))}
        {zeilen.map((z, i) => (
          <circle key={z.id} cx={x(spuren[i])} cy={y(i)} r={z.id === u.kopf && !u.jetzt.length ? 6 : 4.5} style={{ stroke: farbe(spuren[i]), fill: z.id === JETZT ? 'var(--flaeche)' : farbe(spuren[i]) }} />
        ))}
      </svg>
      {zeilen.map(({ id, stand: s }) => (
        <button key={id} role="option" aria-selected={id === gewaehlt} className="stand" style={{ paddingLeft: links, height: ZEILE }} onClick={() => waehlen(id)}>
          {s
            ? <><b className={s.name ? 'benannt' : ''}>{s.name && <Symbol name="fahne" groesse={13} />}<span>{s.name ?? s.anlass ?? (s.eltern === null ? 'Anfang' : kurz(s.aenderungen))}</span></b>
              <small>{wann(s.zeit)}{s.eltern !== null && `, ${dateien(s.aenderungen.length)}`}</small></>
            : <><b><span>Jetzt</span></b><small>{dateien(u.jetzt.length)} seit dem letzten Stand geändert</small></>}
          {(id === JETZT || (id === u.kopf && !u.jetzt.length)) && <i>Du bist hier</i>}
        </button>
      ))}
    </div>
  )
}

/** Lädt beide Fassungen einer Datei. `null` als Stand heißt: die Datei im Projekt. */
function useFassungen(pfad: string | undefined, art: Aenderung['art'] | undefined, von: number | null, bis: number | null, frisch: unknown) {
  const [paar, setPaar] = useState<{ schluessel: string; alt: Uint8Array | null; neu: Uint8Array | null } | null>(null)
  const schluessel = `${pfad} ${art} ${von} ${bis}`
  useEffect(() => {
    if (!pfad) return
    let weg = false
    const projekt = useProjekt.getState().projekt!.pfad
    const lesen = (id: number | null) => (id === null ? rust.dateiRoh(projekt, pfad) : rust.historieRoh(projekt, id, pfad))
    Promise.all([art === 'neu' ? null : lesen(von), art === 'weg' ? null : lesen(bis)])
      .then(([alt, neu]) => weg || setPaar({ schluessel, alt, neu }), (e) => weg || melden(e))
    return () => { weg = true }
  }, [schluessel, frisch])
  return paar?.schluessel === schluessel ? paar : null
}

function Einzelheiten({ u, stand }: { u: Uebersicht; stand: Stand | null }) {
  const projekt = useProjekt((s) => s.projekt)!
  const [mitJetzt, setMitJetzt] = useState(false)
  const [bisJetzt, setBisJetzt] = useState<Aenderung[] | null>(null)
  const [pfad, setPfad] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const jetzt = !!stand && mitJetzt
  useEffect(() => {
    if (!jetzt) return
    let weg = false
    rust.historieVergleich(projekt.pfad, stand!.id).then((l) => weg || setBisJetzt(l), (e) => weg || melden(e))
    return () => { weg = true }
  }, [jetzt, stand?.id, u])
  const liste = !stand ? u.jetzt : jetzt ? bisJetzt ?? [] : stand.aenderungen
  const datei = liste.find((a) => a.pfad === pfad) ?? liste[0]
  const vorgaenger = u.staende.find((s) => s.id === stand?.eltern)
  const [von, bis] = !stand ? [u.kopf, null] : jetzt ? [stand.id, null] : [stand.eltern, stand.id]
  const paar = useFassungen(datei?.pfad, datei?.art, von, bis, bis === null ? u : null)
  const fassung = (s: Stand | undefined | null, inhalt: Uint8Array | null): Fassung => ({ titel: s === null ? 'Jetzt' : s ? heisst(s) : 'Vorher', inhalt })
  const los = (tun: () => Promise<void>) => { setLaeuft(true); void tun().catch((e) => { melden(e); void laden() }).finally(() => setLaeuft(false)) }
  const hier = stand?.id === u.kopf && !u.jetzt.length
  const kopf = u.staende.find((s) => s.id === u.kopf)
  // Aus welchem Stand sich die Datei zurückholen lässt. Gelöschtes gibt es nur noch im Stand davor.
  const davor = !stand ? kopf : jetzt ? stand : vorgaenger
  const quelle = !datei || hier ? null : !stand || jetzt ? (datei.art === 'neu' ? null : davor) : datei.art === 'weg' ? vorgaenger : stand
  return (
    <div className="einzelheiten">
      <div className="titel">
        <div>
          <h2>{stand ? stand.name ?? wann(stand.zeit) : 'Jetzt'}</h2>
          <small>{stand ? [stand.name && wann(stand.zeit), stand.anlass, hier && 'Du bist hier'].filter(Boolean).join(', ') : 'Noch in keinem Stand. Texwell sichert von selbst, sobald genug zusammenkommt.'}</small>
        </div>
        <span className="fuellung" />
        {stand
          ? <><button className="knopf zweit" onClick={() => benennen(stand)}>Benennen …</button>
            {!hier && <button className="knopf haupt" disabled={laeuft} title="Das ganze Projekt wie damals. Der jetzige Stand wird vorher gesichert." onClick={() => los(() => zurueck(stand))}>Hierhin zurück</button>}</>
          : <button className="knopf haupt" onClick={standSichern}>Benennen …</button>}
      </div>
      {stand && !hier && (
        <div className="umschalter" role="group" aria-label="Was verglichen wird">
          <button className="knopf" aria-pressed={!mitJetzt} onClick={() => setMitJetzt(false)}>Was sich hier änderte</button>
          <button className="knopf" aria-pressed={mitJetzt} onClick={() => setMitJetzt(true)}>Vergleich mit jetzt</button>
        </div>
      )}
      {!liste.length && (!jetzt || bisJetzt) && <p className="nichts">{jetzt ? 'Das Projekt sieht gerade genauso aus.' : 'Keine Änderungen.'}</p>}
      <div className="dateiliste">
        {liste.map((a) => (
          <div key={a.pfad} className="zeilenhalter">
            <button className={`zeile ${a === datei ? 'aktiv' : ''}`} title={a.pfad} onClick={() => setPfad(a.pfad)}><span>{a.pfad}</span><small className={a.art}>{ART[a.art]}</small></button>
          </div>
        ))}
      </div>
      {datei && quelle && (
        <div className="einzeln"><button className="knopf" disabled={laeuft} title={`So wie ${heisst(quelle)}`} onClick={() => los(() => dateiZurueck(quelle, datei.pfad))}>Nur „{datei.pfad.split('/').pop()}“ zurückholen</button></div>
      )}
      {datei && paar && <Vergleich key={datei.pfad} pfad={datei.pfad} alt={fassung(davor, paar.alt)} neu={fassung(bis === null ? null : stand, paar.neu)} />}
    </div>
  )
}

export function HistorieReiter() {
  const { uebersicht: u, fehler, gewaehlt } = useHistorie()
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  const baum = useProjekt((s) => s.baum)
  useEffect(zuschauen, [])
  useEffect(() => { void allesSichern() }, [])
  // Beim Tippen nicht nach jedem Speichern alles neu vergleichen.
  useEffect(() => { const t = setTimeout(() => void laden(), 600); return () => clearTimeout(t) }, [gespeichert, baum])
  if (!u) return <div className="leer"><p>{fehler || 'Die Historie wird gelesen …'}</p></div>
  const erste = u.jetzt.length ? JETZT : u.kopf
  const id = gewaehlt === JETZT ? (u.jetzt.length ? JETZT : u.kopf) : u.staende.some((s) => s.id === gewaehlt) ? gewaehlt! : erste
  const weggelassen = Object.entries(u.ausgelassen)
  return (
    <section className="historie" aria-label="Historie">
      <div className="staende">
        <div className="oben"><button className="knopf zweit" onClick={standSichern}><Symbol name="fahne" />Jetzigen Stand benennen …</button></div>
        {fehler && <p className="schlecht" role="alert">{fehler}</p>}
        {u.staende.length ? <Zeitleiste u={u} gewaehlt={id ?? JETZT} waehlen={(id) => useHistorie.setState({ gewaehlt: id })} /> : <p className="nichts">Der erste Stand entsteht gleich von selbst.</p>}
        <small className="hinweis">Texwell sichert nach jeder längeren Schreibpause und vor jeder Nachricht an Claude. Die letzten 50 Stände bleiben, benannte für immer. Hilfsdateien von LaTeX sind nicht dabei.</small>
        {weggelassen.length > 0 && <small className="hinweis">Nicht gesichert: {weggelassen.map(([p, grund]) => `${p} (${grund})`).join(', ')}</small>}
      </div>
      {id !== null && <Einzelheiten key={id} u={u} stand={id === JETZT ? null : u.staende.find((s) => s.id === id)!} />}
    </section>
  )
}
