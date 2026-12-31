// Zweiter Schritt eines neuen Projekts, nach dem Namen: ein Layout wählen oder selbst Angaben machen.
import { useEffect, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Vorlage } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { projektOeffnen } from '../projekt/projekt'
import { pruefen, type Angaben } from './angaben'
import { dateien } from './erzeugen'
import { Formular } from './Formular'
import { Layoutvorschau } from './Layoutvorschau'
import { useVorschau, type Muster } from './vorschau'

/** Fragt den Namen ab. Weiter geht es erst, wenn er noch frei ist. */
export async function neuesProjekt(weiter: (name: string, ordner: string) => void) {
  const ordner = await rust.arbeitsordner()
  fragen({
    titel: 'Neues Projekt', text: `Wie soll es heißen? Es liegt dann unter ${ordner}.`, eingabe: '', ja: 'Konfigurieren',
    tun: async (name) => { await rust.projektnamePruefen(ordner, name); weiter(name, ordner) },
  })
}

const LEER = 'Leeres Projekt', EIGENE = 'Eigene Angaben'
type Wahl = { art: 'leer' | 'eigene' } | { art: 'layout'; name: string }

export function NeuesProjekt({ name, ordner, layout, zurueck }: { name: string; ordner: string; layout?: string; zurueck: () => void }) {
  const [layouts, setLayouts] = useState<Vorlage[]>([])
  const [wahl, setWahl] = useState<Wahl>(layout ? { art: 'layout', name: layout } : { art: 'leer' })
  const [angaben, setAngaben] = useState<Angaben>({})
  const [gelesen, setGelesen] = useState<Record<string, Angaben | null>>({})
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  useEffect(() => { void rust.vorlagen().then((v) => setLayouts(v.filter((l) => l.eigene))).catch(melden) }, [])
  const gewaehlt = wahl.art === 'layout' ? wahl.name : ''
  useEffect(() => {
    if (gewaehlt && !(gewaehlt in gelesen)) void rust.layoutLesen(gewaehlt).then((l) => setGelesen((g) => ({ ...g, [gewaehlt]: l.angaben ? pruefen(l.angaben) : null }))).catch(melden)
  }, [gewaehlt])

  const fertig = gelesen[gewaehlt]
  const muster: Muster = wahl.art === 'eigene' ? { angaben } : wahl.art === 'layout' && fertig !== undefined ? (fertig ? { angaben: fertig } : { vorlage: gewaehlt }) : null
  const stand = useVorschau(muster)
  const anlegen = async () => {
    setLaeuft(true)
    setFehler('')
    try {
      await projektOeffnen(wahl.art === 'eigene' ? await rust.projektAusDateien(ordner, name, dateien(angaben)) : await rust.projektAnlegen(ordner, name, gewaehlt || LEER, wahl.art === 'layout'))
    } catch (e) {
      setFehler(String(e))
      setLaeuft(false)
    }
  }
  const karte = (titel: string, text: string, w: Wahl) => (
    <button key={titel + w.art} type="button" role="radio" aria-checked={JSON.stringify(w) === JSON.stringify(wahl)} onClick={() => setWahl(w)}><b>{titel}</b><small>{text}</small></button>
  )
  return (
    <div className="werkbank">
      <div className="werkzeile">
        <button type="button" className="knopf" onClick={zurueck}><Symbol name="klappe" className="links" />Zurück</button>
        <h1 title={`${ordner}\\${name}`}>{name}</h1>
        <span className="falsch" role="alert">{fehler}</span>
        <button type="button" className="knopf haupt" disabled={laeuft} onClick={() => void anlegen()}>Projekt anlegen</button>
      </div>
      <section className="karte einrichten" aria-label="Layout">
        <h2>Layout</h2>
        <div className="auswahl" role="radiogroup" aria-label="Layout">
          {karte(LEER, 'Nur eine main.tex', { art: 'leer' })}
          {layouts.map((l) => karte(l.name, l.beschreibung, { art: 'layout', name: l.name }))}
          {karte(EIGENE, 'Ränder, Schrift, Überschriften und mehr', { art: 'eigene' })}
        </div>
        {fertig && <button type="button" className="knopf zweit anpassen" onClick={() => { setAngaben(fertig); setWahl({ art: 'eigene' }) }}>Für dieses Projekt anpassen</button>}
        {wahl.art === 'eigene' && <><p className="leise">Fülle nur aus, was dir wichtig ist. Den Rest bestimmt LaTeX.</p><Formular angaben={angaben} aendern={setAngaben} /></>}
      </section>
      <Layoutvorschau stand={stand} leer="Ein leeres Dokument ohne eigene Einstellungen." />
    </div>
  )
}
