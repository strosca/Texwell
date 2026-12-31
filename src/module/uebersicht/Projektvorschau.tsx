// Rechts auf der Startseite: das gewählte Projekt mit seinem PDF und den wichtigsten Daten.
import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { ordnername } from '../../gemeinsam/ordnername'
import { rust, type Ueberblick } from '../../gemeinsam/rust'
import { Blaetter } from '../pdf/Blaetter'
import { projektOeffnen, useProjekt } from '../projekt/projekt'
import { groesse, lesen, wann } from './daten'

type Stand = { uebersicht: Ueberblick; inhalt: ReturnType<typeof lesen>; pdf: Uint8Array | null } | { fehler: string } | null

export function Projektvorschau({ pfad }: { pfad: string }) {
  const { geoeffnet, projekte } = useProjekt((s) => s.einstellungen)
  const gemerkt = projekte[pfad]?.haupt ?? null
  const [stand, setStand] = useState<Stand>(null)
  const [seiten, setSeiten] = useState(0)
  useEffect(() => {
    let weg = false
    void (async () => {
      const uebersicht = await rust.ueberblick(pfad)
      const inhalt = lesen(uebersicht.texte, gemerkt)
      if (!weg) setStand({ uebersicht, inhalt, pdf: null })
      const pdf = inhalt.haupt ? await rust.ueberblickPdf(pfad, inhalt.haupt) : new Uint8Array()
      if (!weg) setStand({ uebersicht, inhalt, pdf })
    })().catch((e) => { if (!weg) setStand({ fehler: String(e) }) })
    return () => { weg = true }
  }, [pfad, gemerkt])

  const da = stand && 'inhalt' in stand ? stand : null
  const zeiten = geoeffnet?.[pfad]
  const daten: [string, string | undefined][] = [
    ['Titel', da?.inhalt.titel], ['Geöffnet', zeiten ? wann(zeiten) : undefined], ['Geändert', da?.uebersicht.geaendert ? wann(da.uebersicht.geaendert) : undefined],
    ['Umfang', da ? [seiten && `${seiten} ${seiten === 1 ? 'Seite' : 'Seiten'}`, da.inhalt.woerter && `${da.inhalt.woerter.toLocaleString('de-DE')} Wörter`].filter(Boolean).join(', ') : undefined],
    ['Größe', da ? `${da.uebersicht.dateien.toLocaleString('de-DE')} Dateien, ${groesse(da.uebersicht.groesse)}` : undefined], ['Hauptdatei', da?.inhalt.haupt ?? undefined], ['Ordner', pfad],
  ]
  return (
    <section className="karte projektblatt" aria-label={`Vorschau von ${ordnername(pfad)}`}>
      <div className="kopfzeile"><h2 title={pfad}>{ordnername(pfad)}</h2><button className="knopf haupt" disabled={!!stand && 'fehler' in stand} onClick={() => void projektOeffnen(pfad).catch(melden)}>Öffnen</button></div>
      <div className="inhalt">
        <div className="bild">
          {stand && 'fehler' in stand ? <p className="leerstand">{stand.fehler}</p>
            : da?.pdf?.length ? <Blaetter pdf={da.pdf} beiSeiten={setSeiten} />
            : da?.pdf && <p className="leerstand">Noch kein PDF. Es entsteht, sobald du das Projekt öffnest.</p>}
        </div>
        <dl>{daten.map(([name, wert]) => wert && <div key={name}><dt>{name}</dt><dd title={wert}>{wert}</dd></div>)}</dl>
      </div>
    </section>
  )
}
