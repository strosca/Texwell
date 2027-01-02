// Die Maske, in der Vorlagen entstehen: aus einem Projekt abgeleitet, nach Angaben von Hand oder mit Claude.
import { open } from '@tauri-apps/plugin-dialog'
import { useEffect, useRef, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { ordnername } from '../../gemeinsam/ordnername'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { useProjekt } from '../projekt/projekt'
import { pruefen, type Angaben } from './angaben'
import { entwerfen } from './claude'
import { dateien } from './erzeugen'
import { Formular } from './Formular'
import { aendern, ausProjekt, type Geruest, type Zug } from './geruest'
import { GeruestTeil, Wunschfeld, type Markierung } from './GeruestTeil'
import { Layoutvorschau } from './Layoutvorschau'
import { useVorschau } from './vorschau'

/** Woran gerade gearbeitet wird. `alt`: Name der gespeicherten Vorlage, die dadurch ersetzt wird. */
export type Arbeit = { name: string; alt: string | null; angaben: Angaben; geruest?: Geruest | null }
export const LEERE_ARBEIT: Arbeit = { name: '', alt: null, angaben: {} }

// Ungespeichertes überlebt einen Absturz und das Schließen des Fensters.
const PLATZ = 'texwell-layoutentwurf'
export const entwurfMerken = (a: Arbeit | null) => {
  // Sehr große Vorlagen passen nicht hinein, dann gibt es eben keinen Entwurf.
  try { if (a) localStorage.setItem(PLATZ, JSON.stringify(a)); else localStorage.removeItem(PLATZ) } catch { localStorage.removeItem(PLATZ) }
}
export function entwurfLesen(): Arbeit | null {
  try {
    const a = JSON.parse(localStorage.getItem(PLATZ) ?? 'null') as Arbeit | null
    return a && { name: String(a.name), alt: a.alt ? String(a.alt) : null, angaben: pruefen(a.angaben), geruest: a.geruest?.dateien && a.geruest.beilagen?.dateien ? a.geruest : null }
  } catch { return null }
}

export function Werkstatt({ anfang, zu }: { anfang: Arbeit; zu: (gespeichert?: string) => void }) {
  const [name, setName] = useState(anfang.name)
  const [angaben, setAngaben] = useState(anfang.angaben)
  const [geruest, setGeruest] = useState(anfang.geruest ?? null)
  const [markiert, setMarkiert] = useState<Markierung | null>(null)
  const [fehler, setFehler] = useState('')
  const [wunsch, setWunsch] = useState('')
  const [denkt, setDenkt] = useState(false)
  const [liest, setLiest] = useState(false)
  const [antwort, setAntwort] = useState<{ text: string; vorher?: Angaben } | null>(null)
  const [verlauf, setVerlauf] = useState<Zug[]>([])
  /** Frühere Fassungen für „Rückgängig“, die jüngste zuletzt. */
  const [frueher, setFrueher] = useState<{ geruest: Geruest; verlauf: Zug[]; abgeleitet: Geruest | null; folge?: string }[]>([])
  const aendernMit = (neu: Geruest, folge?: string) => {
    if (geruest) setFrueher((l) => (folge && l.at(-1)?.folge === folge ? l : [...l.slice(-99), { geruest, verlauf, abgeleitet: abgeleitet.current, folge }]))
    setGeruest(neu)
  }
  const rueckgaengig = () => {
    const alt = frueher.at(-1)
    if (!alt || denkt) return
    setFrueher(frueher.slice(0, -1))
    abgeleitet.current = alt.abgeleitet
    setGeruest(alt.geruest)
    setVerlauf(alt.verlauf)
  }
  // Am Fenster, denn mit einem entfernten Eintrag verschwindet auch der Knopf, der den Fokus hatte.
  const taste = useRef(rueckgaengig)
  taste.current = rueckgaengig
  useEffect(() => {
    const hoeren = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.shiftKey || e.key.toLowerCase() !== 'z' || (e.target as Element).matches?.('textarea, input:not([type=checkbox])')) return
      e.preventDefault()
      taste.current()
    }
    window.addEventListener('keydown', hoeren)
    return () => window.removeEventListener('keydown', hoeren)
  }, [])
  const freigegeben = useRef(false)
  /** Das Gerüst, wie es aus dem Projekt kam. Weicht es ab, hat der Nutzer oder Claude etwas geändert. */
  const abgeleitet = useRef<Geruest | null>(null)
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  const start = useRef(JSON.stringify([anfang.name, anfang.angaben, anfang.geruest ?? null]))
  const geaendert = JSON.stringify([name, angaben, geruest]) !== start.current || !anfang.alt
  const stand = useVorschau(liest ? null : geruest ? { geruest } : { angaben })
  const etwasDa = Object.keys(angaben).length > 0, leer = !name.trim() && !etwasDa && !geruest
  useEffect(() => { if (geaendert && !leer) entwurfMerken({ name, alt: anfang.alt, angaben, geruest }) }, [name, angaben, geruest])
  const da = useRef(true)
  useEffect(() => { da.current = true; return () => { da.current = false; void rust.layoutEntwerfenAbbrechen().catch(() => {}) } }, [])

  const ableiten = async (pfad: string) => {
    setLiest(true)
    setFehler('')
    try {
      const neu = await ausProjekt(pfad)
      if (da.current) { abgeleitet.current = neu; setGeruest(neu); setFrueher([]); setMarkiert(null) }
    } catch (e) { if (da.current) setFehler(String(e)) }
    if (da.current) setLiest(false)
  }
  const kapitelWaehlen = (auswahl: number[]) => {
    if (!geruest?.beilagen.projekt) return
    const tun = async () => {
      const neu = await ausProjekt(geruest.beilagen.projekt!, auswahl)
      if (!da.current) return
      aendernMit(neu)
      abgeleitet.current = neu
      setVerlauf([])
    }
    if (abgeleitet.current === geruest) return void tun().catch((e) => setFehler(String(e)))
    fragen({ titel: 'Kapitel neu zusammenstellen?', text: 'Texwell leitet die Vorlage dafür noch einmal aus dem Projekt ab. Deine Änderungen daran und die von Claude fallen weg, mit „Rückgängig“ kommen sie zurück.', ja: 'Neu zusammenstellen', tun })
  }
  const anderer = async () => {
    const pfad = await open({ directory: true, title: 'Projekt, aus dem die Vorlage entsteht' })
    if (pfad) await ableiten(pfad)
  }

  const verwerfen = async () => { entwurfMerken(null); zu() }
  const zurueck = () => (geaendert && !leer ? fragen({ titel: 'Änderungen verwerfen?', text: 'Diese Vorlage ist noch nicht gespeichert.', ja: 'Verwerfen', tun: verwerfen }) : void verwerfen())
  const speichern = async () => {
    setFehler('')
    try {
      if (geruest) await rust.layoutSpeichern(name.trim(), anfang.alt, geruest.dateien, null, geruest.beilagen)
      else await rust.layoutSpeichern(name.trim(), anfang.alt, dateien(angaben), angaben)
      entwurfMerken(null)
      melden(`Vorlage „${name.trim()}“ gespeichert.`)
      zu(name.trim())
    } catch (e) { setFehler(String(e)) }
  }

  const angabenAnClaude = async () => {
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
  const geruestAnClaude = async (g: Geruest) => {
    const w = wunsch.trim()
    setDenkt(true)
    try {
      const neu = await aendern(w, g, verlauf)
      if (!da.current) return
      if (neu) {
        const anders = JSON.stringify(neu.dateien) !== JSON.stringify(g.dateien)
        setVerlauf((v) => [...v, { wunsch: w, antwort: neu.hinweis, vorher: anders ? g.dateien : undefined }])
        if (anders) aendernMit({ ...g, dateien: neu.dateien })
        setWunsch('')
      }
    } catch (e) { if (da.current) setVerlauf((v) => [...v, { wunsch: w, antwort: String(e), fehler: true }]) }
    if (da.current) setDenkt(false)
  }
  const senden = () => {
    if (!wunsch.trim() || denkt) return
    if (!geruest) return void angabenAnClaude()
    if (freigegeben.current) return void geruestAnClaude(geruest)
    fragen({
      titel: 'Hast du das Gerüst durchgesehen?',
      text: 'Claude bekommt alle Textdateien dieser Vorlage, auch die Namen der Betreuenden und die gewählten Überschriften, aber keine Bilder und nichts vom übrigen Projekt. Unter „Das steht noch darin“ siehst du, was noch zu lesen ist, und kannst es ändern.',
      ja: 'An Claude senden',
      tun: async () => { freigegeben.current = true; void geruestAnClaude(geruest) },
    })
  }
  const feld = { wunsch, setWunsch, denkt, senden, abbrechen: () => void rust.layoutEntwerfenAbbrechen().catch(melden) }
  return (
    <div className="werkbank">
      <div className="werkzeile">
        <button type="button" className="knopf" onClick={zurueck}><Symbol name="klappe" className="links" />Zurück</button>
        <input aria-label="Name der Vorlage" placeholder="Name der Vorlage" value={name} spellCheck={false} onChange={(e) => { setName(e.target.value); setFehler('') }} />
        <span className="falsch" role="alert">{fehler}</span>
        <button type="button" className="knopf haupt" title={name.trim() ? '' : 'Gib der Vorlage erst einen Namen'} disabled={!name.trim() || !geaendert || denkt || liest} onClick={() => void speichern()}>Speichern</button>
      </div>
      <section className="karte einrichten" aria-label="Vorlage einrichten">
        {liest ? <p className="leise" role="status"><i className="kreis" />Texwell liest das Projekt und entfernt Text und Namen</p>
          : geruest ? (
            <GeruestTeil zeigen={setMarkiert} zurueck={frueher.length ? rueckgaengig : undefined} geruest={geruest} setGeruest={aendernMit} verlauf={verlauf} denkt={denkt} kapitelWaehlen={kapitelWaehlen} zurueckZu={(i) => { aendernMit({ ...geruest, dateien: verlauf[i].vorher! }); setVerlauf(verlauf.slice(0, i)) }}>
              <Wunschfeld titel="Was soll Claude ändern?" beispiel="Zum Beispiel: Kapitelüberschriften kleiner, Seitenzahl unten rechts" {...feld}>
                {denkt && <p className="leise" role="status"><i className="kreis" />Claude ändert die Vorlage</p>}
              </Wunschfeld>
            </GeruestTeil>
          ) : (
            <>
              {!etwasDa && !anfang.alt && (
                <div className="ableiten">
                  <h2>Aus einem Projekt ableiten</h2>
                  <p className="leise">Aussehen, eigene Befehle und Deckblatt bleiben, auch Uni und Betreuende. Der Text fällt weg, welche Überschriften bleiben, wählst du danach. Dein Name, Titel, Datum und Matrikelnummer werden zu Platzhaltern. Das Projekt selbst bleibt unverändert, und alles passiert auf deinem PC.</p>
                  <div className="zeile-knoepfe">
                    {zuletzt.slice(0, 5).map((p) => <button key={p} type="button" className="knopf zweit" title={p} onClick={() => void ableiten(p)}>{ordnername(p)}</button>)}
                    <button type="button" className="knopf zweit" onClick={() => void anderer().catch(melden)}><Symbol name="ordner" />Anderer Ordner</button>
                  </div>
                </div>
              )}
              <Wunschfeld titel={etwasDa ? 'Was soll Claude ändern?' : 'Oder mit Claude nach einer Beschreibung'} beispiel={etwasDa ? 'Zum Beispiel: Überschriften etwas kleiner und dunkelblau' : 'Zum Beispiel: Bachelorarbeit, Times 12 pt, Zeilenabstand 1,5, links 3 cm Rand, Seitenzahl unten rechts'} {...feld}>
                {denkt ? <p className="leise" role="status"><i className="kreis" />Claude stellt die Vorlage zusammen</p>
                  : antwort ? <p role="status">{antwort.text}{antwort.vorher && <button type="button" className="knopf" onClick={() => { setAngaben(antwort.vorher!); setAntwort(null) }}>Rückgängig</button>}</p>
                  : <p className="leise">Claude bekommt nur diese Beschreibung und die Einstellungen unten. Die Felder mit Titel, Namen und Matrikelnummer bleiben auf deinem PC.</p>}
              </Wunschfeld>
              <p className="leise">Oder von Hand: Fülle nur aus, was dir wichtig ist. Den Rest bestimmt LaTeX.</p>
              <Formular angaben={angaben} aendern={setAngaben} />
            </>
          )}
      </section>
      <Layoutvorschau stand={stand} markiert={markiert} leer="" beheben={(f) => { setWunsch(`LaTeX meldet damit Fehler. Bitte beheben:\n${f}`); document.getElementById('layoutwunsch')?.focus() }} />
    </div>
  )
}
