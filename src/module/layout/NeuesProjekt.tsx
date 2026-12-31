// Zweiter Schritt eines neuen Projekts, nach dem Namen: leer, eigene Angaben oder eine gespeicherte Vorlage.
import { useEffect, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Vorlage } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { projektOeffnen } from '../projekt/projekt'
import { pruefen, type Angaben } from './angaben'
import { dateien } from './erzeugen'
import { Formular } from './Formular'
import { Uebernehmen } from './Layouts'
import { Layoutvorschau } from './Layoutvorschau'
import { useVorschau, type Muster } from './vorschau'
import { entwurfLesen, LEERE_ARBEIT, Werkstatt, type Arbeit } from './Werkstatt'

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
  /** Hier entsteht gerade eine neue Vorlage. Danach ist sie gleich gewählt. */
  const [arbeit, setArbeit] = useState<Arbeit | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  const laden = () => rust.vorlagen().then((v) => setLayouts(v.filter((l) => l.eigene))).catch(melden)
  useEffect(() => { void laden() }, [])
  const waehlen = (l: string) => { setGelesen(({ [l]: _, ...rest }) => rest); setWahl({ art: 'layout', name: l }); void laden() }
  const gewaehlt = wahl.art === 'layout' ? wahl.name : ''
  useEffect(() => {
    if (gewaehlt && !(gewaehlt in gelesen)) void rust.layoutLesen(gewaehlt).then((l) => setGelesen((g) => ({ ...g, [gewaehlt]: l.angaben ? pruefen(l.angaben) : null }))).catch(melden)
  }, [gewaehlt, gelesen])

  const fertig = gelesen[gewaehlt]
  const muster: Muster = arbeit ? null : wahl.art === 'eigene' ? { angaben } : wahl.art === 'layout' && fertig !== undefined ? (fertig ? { angaben: fertig } : { vorlage: gewaehlt }) : null
  const stand = useVorschau(muster)
  if (arbeit) return <Werkstatt anfang={arbeit} zu={(gespeichert) => { setArbeit(null); if (gespeichert) waehlen(gespeichert) }} />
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
      <section className="karte einrichten" aria-label="Womit anfangen">
        <div role="radiogroup" aria-label="Womit anfangen">
          <div className="auswahl">
            {karte(LEER, 'Nur eine main.tex', { art: 'leer' })}
            {karte(EIGENE, 'Ränder, Schrift, Überschriften und mehr', { art: 'eigene' })}
          </div>
          <h2 className="meine">Meine Vorlagen</h2>
          <div className="auswahl">
            {layouts.map((l) => karte(l.name, l.beschreibung, { art: 'layout', name: l.name }))}
            <button type="button" className="hinzu" onClick={() => setArbeit(entwurfLesen() ?? { ...LEERE_ARBEIT })}><b><Symbol name="neu" />Neue Vorlage …</b><small>Aus einem Projekt, mit Claude oder von Hand</small></button>
          </div>
        </div>
        {fertig && <button type="button" className="knopf zweit anpassen" onClick={() => { setAngaben(fertig); setWahl({ art: 'eigene' }) }}>Für dieses Projekt anpassen</button>}
        <Uebernehmen fertig={waehlen} />
        {wahl.art === 'eigene' && <><p className="leise">Fülle nur aus, was dir wichtig ist. Den Rest bestimmt LaTeX.</p><Formular angaben={angaben} aendern={setAngaben} /></>}
      </section>
      <Layoutvorschau stand={stand} leer="Ein leeres Dokument ohne eigene Einstellungen." />
    </div>
  )
}
