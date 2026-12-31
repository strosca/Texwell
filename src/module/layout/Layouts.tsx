// Gespeicherte Vorlagen ansehen, bearbeiten, löschen und neue hinzufügen.
import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Vorlage } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { importieren, vorlageLoeschen } from '../vorlagen/vorlagen'
import { pruefen } from './angaben'
import { ausVorlage, vorgemerktesProjekt } from './geruest'
import { Layoutvorschau } from './Layoutvorschau'
import { useVorschau, type Muster } from './vorschau'
import { entwurfLesen, LEERE_ARBEIT, Werkstatt } from './Werkstatt'

/** Fertige Dateien, die unverändert zur Vorlage werden. */
export function Uebernehmen({ fertig }: { fertig: (name: string) => void }) {
  return (
    <div className="zeile-knoepfe unten">
      <span>Fertige Vorlage übernehmen:</span>
      <button type="button" className="knopf zweit" onClick={() => void importieren('ordner', fertig).catch(melden)}>Ordner …</button>
      <button type="button" className="knopf zweit" onClick={() => void importieren('zip', fertig).catch(melden)}>ZIP-Datei …</button>
    </div>
  )
}

export function Layouts({ zurueck, projektDamit }: { zurueck: () => void; projektDamit: (layout: string) => void }) {
  const [layouts, setLayouts] = useState<Vorlage[]>([])
  const [ableiten] = useState(vorgemerktesProjekt)
  const [arbeit, setArbeit] = useState(() => (ableiten ? LEERE_ARBEIT : entwurfLesen()))
  const [wahl, setWahl] = useState('')
  const [muster, setMuster] = useState<Muster>(null)
  const laden = async (waehlen?: string) => {
    const eigene = (await rust.vorlagen()).filter((l) => l.eigene)
    setLayouts(eigene)
    setWahl((w) => (eigene.some((l) => l.name === (waehlen ?? w)) ? (waehlen ?? w) : (eigene[0]?.name ?? '')))
  }
  useEffect(() => { void laden().catch(melden) }, [])
  useEffect(() => {
    let weg = false
    if (!wahl || arbeit) return setMuster(null)
    void rust.layoutLesen(wahl).then((l) => { if (!weg) setMuster(l.angaben ? { angaben: pruefen(l.angaben) } : { vorlage: wahl }) }).catch(melden)
    return () => { weg = true }
  }, [wahl, arbeit])
  const stand = useVorschau(muster)
  if (arbeit) return <Werkstatt anfang={arbeit} projekt={arbeit === LEERE_ARBEIT ? ableiten : ''} zu={(gespeichert) => { setArbeit(null); if (gespeichert) void laden(gespeichert).catch(melden) }} />

  const gewaehlt = layouts.find((l) => l.name === wahl)
  const bearbeiten = async () => setArbeit(muster && 'angaben' in muster ? { name: wahl, alt: wahl, angaben: muster.angaben } : { name: wahl, alt: wahl, angaben: {}, geruest: await ausVorlage(wahl) })
  return (
    <div className="werkbank">
      <div className="werkzeile">
        <button type="button" className="knopf" onClick={zurueck}><Symbol name="klappe" className="links" />Zurück</button>
        <h1>Vorlagen</h1><span className="falsch" />
        <button type="button" className="knopf haupt" onClick={() => setArbeit({ ...LEERE_ARBEIT })}><Symbol name="neu" />Neue Vorlage</button>
      </div>
      <section className="karte einrichten" aria-label="Meine Vorlagen">
        <div className="auswahl" role="radiogroup" aria-label="Meine Vorlagen">
          {layouts.map((l) => <button key={l.name} type="button" role="radio" aria-checked={l.name === wahl} onClick={() => setWahl(l.name)}><b>{l.name}</b><small>{l.beschreibung}</small></button>)}
        </div>
        {!layouts.length && <p className="leise">Noch keine Vorlagen. Eine Vorlage legt fest, wie neue Projekte aussehen. Am schnellsten entsteht sie aus einem Projekt, das du schon hast.</p>}
        {gewaehlt && (
          <div className="zeile-knoepfe">
            <button type="button" className="knopf zweit" onClick={() => projektDamit(wahl)}>Neues Projekt damit …</button>
            <button type="button" className="knopf zweit" disabled={!muster} onClick={() => void bearbeiten().catch(melden)}><Symbol name="stift" />Bearbeiten</button>
            <button type="button" className="knopf zweit" onClick={() => vorlageLoeschen(wahl, () => void laden().catch(melden))}><Symbol name="weg" />Löschen</button>
          </div>
        )}
        <Uebernehmen fertig={(name) => void laden(name).catch(melden)} />
      </section>
      <Layoutvorschau stand={stand} leer="Hier erscheint die gewählte Vorlage." />
    </div>
  )
}
