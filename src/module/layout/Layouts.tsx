// Layouts verwalten und erstellen, von Hand oder nach einer Beschreibung mit Claude.
import { useEffect, useRef, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Vorlage } from '../../gemeinsam/rust'
import { ClaudeZeichen, Symbol } from '../../gemeinsam/Symbol'
import { importieren, vorlageLoeschen } from '../vorlagen/vorlagen'
import { pruefen, type Angaben } from './angaben'
import { entwerfen } from './claude'
import { dateien } from './erzeugen'
import { Formular } from './Formular'
import { Layoutvorschau } from './Layoutvorschau'
import { useVorschau, type Muster } from './vorschau'

/** Woran gerade gearbeitet wird. `alt`: Name des gespeicherten Layouts, das dadurch ersetzt wird. */
type Arbeit = { name: string; alt: string | null; angaben: Angaben }

// Ungespeichertes überlebt einen Absturz und das Schließen des Fensters.
const PLATZ = 'texwell-layoutentwurf'
const entwurfMerken = (a: Arbeit | null) => (a ? localStorage.setItem(PLATZ, JSON.stringify(a)) : localStorage.removeItem(PLATZ))
function entwurfLesen(): Arbeit | null {
  try {
    const a = JSON.parse(localStorage.getItem(PLATZ) ?? 'null') as Arbeit | null
    return a && { name: String(a.name), alt: a.alt ? String(a.alt) : null, angaben: pruefen(a.angaben) }
  } catch { return null }
}

export function Layouts({ zurueck, projektDamit }: { zurueck: () => void; projektDamit: (layout: string) => void }) {
  const [layouts, setLayouts] = useState<Vorlage[]>([])
  const [arbeit, setArbeit] = useState(entwurfLesen)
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
  if (arbeit) return <Werkstatt anfang={arbeit} zu={(gespeichert) => { setArbeit(null); if (gespeichert) void laden(gespeichert).catch(melden) }} />

  const gewaehlt = layouts.find((l) => l.name === wahl), importiert = (name: string) => void laden(name).catch(melden)
  return (
    <div className="werkbank">
      <div className="werkzeile">
        <button type="button" className="knopf" onClick={zurueck}><Symbol name="klappe" className="links" />Zurück</button>
        <h1>Layouts</h1><span className="falsch" />
        <button type="button" className="knopf haupt" onClick={() => setArbeit({ name: '', alt: null, angaben: {} })}><Symbol name="neu" />Neues Layout</button>
      </div>
      <section className="karte einrichten" aria-label="Gespeicherte Layouts">
        <div className="auswahl" role="radiogroup" aria-label="Gespeicherte Layouts">
          {layouts.map((l) => <button key={l.name} type="button" role="radio" aria-checked={l.name === wahl} onClick={() => setWahl(l.name)}><b>{l.name}</b><small>{l.beschreibung}</small></button>)}
        </div>
        {!layouts.length && <p className="leise">Noch keine Layouts. Ein Layout legt fest, wie neue Projekte aussehen: Ränder, Schrift, Überschriften und mehr.</p>}
        {gewaehlt && (
          <div className="zeile-knoepfe">
            <button type="button" className="knopf zweit" onClick={() => projektDamit(wahl)}>Neues Projekt damit …</button>
            {muster && 'angaben' in muster && <button type="button" className="knopf zweit" onClick={() => setArbeit({ name: wahl, alt: wahl, angaben: muster.angaben })}><Symbol name="stift" />Bearbeiten</button>}
            <button type="button" className="knopf zweit" onClick={() => vorlageLoeschen(wahl, () => void laden().catch(melden))}><Symbol name="weg" />Löschen</button>
          </div>
        )}
        <div className="zeile-knoepfe unten">
          <span>Aus fertigen Dateien:</span>
          <button type="button" className="knopf zweit" onClick={() => void importieren('ordner', importiert).catch(melden)}>Ordner …</button>
          <button type="button" className="knopf zweit" onClick={() => void importieren('zip', importiert).catch(melden)}>ZIP-Datei …</button>
        </div>
      </section>
      <Layoutvorschau stand={stand} leer="Hier erscheint das gewählte Layout mit einem Beispieltext." />
    </div>
  )
}

function Werkstatt({ anfang, zu }: { anfang: Arbeit; zu: (gespeichert?: string) => void }) {
  const [name, setName] = useState(anfang.name)
  const [angaben, setAngaben] = useState(anfang.angaben)
  const [fehler, setFehler] = useState('')
  const [wunsch, setWunsch] = useState('')
  const [denkt, setDenkt] = useState(false)
  const [antwort, setAntwort] = useState<{ text: string; vorher?: Angaben } | null>(null)
  const feld = useRef<HTMLTextAreaElement>(null)
  const start = useRef(JSON.stringify([anfang.name, anfang.angaben]))
  const geaendert = JSON.stringify([name, angaben]) !== start.current || !anfang.alt
  const stand = useVorschau({ angaben })
  const leer = !name.trim() && !Object.keys(angaben).length
  useEffect(() => { if (geaendert && !leer) entwurfMerken({ name, alt: anfang.alt, angaben }) }, [name, angaben])
  const da = useRef(true)
  useEffect(() => { da.current = true; return () => { da.current = false; void rust.layoutEntwerfenAbbrechen().catch(() => {}) } }, [])

  const verwerfen = async () => { entwurfMerken(null); zu() }
  const zurueck = () => (geaendert && !leer ? fragen({ titel: 'Änderungen verwerfen?', text: 'Dieses Layout ist noch nicht gespeichert.', ja: 'Verwerfen', tun: verwerfen }) : void verwerfen())
  const speichern = async () => {
    setFehler('')
    try {
      await rust.layoutSpeichern(name.trim(), anfang.alt, dateien(angaben), angaben)
      entwurfMerken(null)
      melden(`Layout „${name.trim()}“ gespeichert.`)
      zu(name.trim())
    } catch (e) { setFehler(String(e)) }
  }
  const fragenAnClaude = async () => {
    if (!wunsch.trim() || denkt) return
    setDenkt(true)
    setAntwort(null)
    try {
      const neu = await entwerfen(wunsch.trim(), angaben)
      if (!da.current) return
      if (neu) {
        setAntwort({ text: neu.hinweis || 'Fertig.', vorher: angaben })
        setAngaben(neu.angaben)
        if (!name.trim()) setName(neu.name)
        setWunsch('')
      }
    } catch (e) { if (da.current) setAntwort({ text: String(e) }) }
    if (da.current) setDenkt(false)
  }
  const etwasDa = Object.keys(angaben).length > 0
  return (
    <div className="werkbank">
      <div className="werkzeile">
        <button type="button" className="knopf" onClick={zurueck}><Symbol name="klappe" className="links" />Zurück</button>
        <input aria-label="Name des Layouts" placeholder="Name des Layouts" value={name} spellCheck={false} onChange={(e) => { setName(e.target.value); setFehler('') }} />
        <span className="falsch" role="alert">{fehler}</span>
        <button type="button" className="knopf haupt" disabled={!name.trim() || !geaendert || denkt} onClick={() => void speichern()}>Speichern</button>
      </div>
      <section className="karte einrichten" aria-label="Angaben">
        <div className="layoutwunsch">
          <label htmlFor="layoutwunsch"><ClaudeZeichen />{etwasDa ? 'Was soll Claude ändern?' : 'Mit Claude erstellen'}</label>
          <div className="wunschzeile">
            <textarea id="layoutwunsch" ref={feld} rows={2} disabled={denkt} value={wunsch} placeholder={etwasDa ? 'Zum Beispiel: Überschriften etwas kleiner und dunkelblau' : 'Zum Beispiel: Bachelorarbeit, Times 12 pt, Zeilenabstand 1,5, links 3 cm Rand, Seitenzahl unten rechts'}
              onChange={(e) => setWunsch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void fragenAnClaude() } }} />
            <button type="button" className="knopf senden" title={denkt ? 'Abbrechen' : 'An Claude senden'} aria-label={denkt ? 'Abbrechen' : 'An Claude senden'} disabled={!denkt && !wunsch.trim()} onClick={() => (denkt ? void rust.layoutEntwerfenAbbrechen().catch(melden) : void fragenAnClaude())}><Symbol name={denkt ? 'stopp' : 'senden'} /></button>
          </div>
          {denkt ? <p className="leise" role="status"><i className="kreis" />Claude stellt das Layout zusammen …</p>
            : antwort ? <p role="status">{antwort.text}{antwort.vorher && <button type="button" className="knopf" onClick={() => { setAngaben(antwort.vorher!); setAntwort(null) }}>Rückgängig</button>}</p>
            : <p className="leise">Claude bekommt nur diese Beschreibung und die Einstellungen unten. Die Felder mit Titel, Namen und Matrikelnummer bleiben auf deinem PC.</p>}
        </div>
        <p className="leise">Oder von Hand: Fülle nur aus, was dir wichtig ist. Den Rest bestimmt LaTeX.</p>
        <Formular angaben={angaben} aendern={setAngaben} />
      </section>
      <Layoutvorschau stand={stand} leer="" beheben={(f) => { setWunsch(`LaTeX meldet damit Fehler. Bitte beheben:\n${f}`); feld.current?.focus() }} />
    </div>
  )
}
