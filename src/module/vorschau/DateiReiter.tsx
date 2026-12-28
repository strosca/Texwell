// Inhalt eines Datei-Reiters: Editor für Text, sonst eine Vorschau. SVG und CSV können beides.
import type { IDockviewPanelProps } from 'dockview-react'
import { useEffect, useRef, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { Symbol } from '../../gemeinsam/Symbol'
import { EditorReiter } from '../editor/EditorReiter'
import { Ansicht } from '../pdf/ansicht'
import { useProjekt } from '../projekt/projekt'
import { auchText, bildAdresse, inhalt, vorschauArt } from './art'
import { csvLesen } from './csv'

const ZEILEN = 2000
const projektPfad = () => useProjekt.getState().projekt!.pfad

function Zoom({ prozent, zoomen, breite }: { prozent: number; zoomen: (f: number) => void; breite: () => void }) {
  return (
    <>
      <button className="knopf" title="Kleiner (Strg und Mausrad)" aria-label="Kleiner" onClick={() => zoomen(1 / 1.15)}><Symbol name="minus" groesse={13} /></button>
      <span className="zahl">{prozent} %</span>
      <button className="knopf" title="Größer (Strg und Mausrad)" aria-label="Größer" onClick={() => zoomen(1.15)}><Symbol name="neu" groesse={13} /></button>
      <button className="knopf" title="Einpassen" aria-label="Einpassen" onClick={breite}><Symbol name="breite" /></button>
    </>
  )
}

function Bild({ pfad, umschalter }: { pfad: string; umschalter: React.ReactNode }) {
  const baum = useProjekt((s) => s.baum) // wird bei jeder Änderung im Projekt neu geladen
  const [bild, setBild] = useState<{ adresse: string; fehler: string }>({ adresse: '', fehler: '' })
  const [masse, setMasse] = useState({ b: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  const [platz, setPlatz] = useState({ b: 0, h: 0 })
  const flaeche = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let adresse = '', weg = false
    bildAdresse(projektPfad(), pfad).then(
      (a) => { adresse = a; if (weg) URL.revokeObjectURL(a); else setBild({ adresse: a, fehler: '' }) },
      (e) => !weg && setBild({ adresse: '', fehler: String(e) }),
    )
    return () => { weg = true; if (adresse) URL.revokeObjectURL(adresse) }
  }, [pfad, baum])
  const passend = masse.b && platz.b ? Math.min(1, (platz.b - 32) / masse.b, (platz.h - 32) / masse.h) : 1
  const gilt = zoom ?? passend
  const zoomen = (f: number) => setZoom(Math.min(16, Math.max(0.05, gilt * f)))
  const rad = useRef(zoomen)
  rad.current = zoomen
  useEffect(() => {
    const f = flaeche.current!
    const groesse = new ResizeObserver(() => f.clientWidth && setPlatz({ b: f.clientWidth, h: f.clientHeight }))
    groesse.observe(f)
    const drehen = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      rad.current(e.deltaY < 0 ? 1.1 : 1 / 1.1)
    }
    f.addEventListener('wheel', drehen, { passive: false })
    return () => { groesse.disconnect(); f.removeEventListener('wheel', drehen) }
  }, [])
  return (
    <div className="vorschau">
      <div className="leiste">
        {umschalter}
        {masse.b > 0 && <span>{masse.b} × {masse.h}</span>}
        <span className="fuellung" />
        <Zoom prozent={Math.round(gilt * 100)} zoomen={zoomen} breite={() => setZoom(null)} />
      </div>
      <div className="flaeche" ref={flaeche}>
        {bild.fehler ? <p className="schlecht" role="alert">{bild.fehler}</p> : bild.adresse && (
          <img
            src={bild.adresse} alt={pfad} draggable={false} style={{ width: masse.b ? masse.b * gilt : undefined }}
            onLoad={(e) => setMasse({ b: e.currentTarget.naturalWidth || 300, h: e.currentTarget.naturalHeight || 150 })}
            onError={() => setBild({ adresse: '', fehler: 'Dieses Bild lässt sich nicht anzeigen. Die Datei ist beschädigt oder unvollständig.' })}
          />
        )}
      </div>
    </div>
  )
}

function Pdf({ pfad }: { pfad: string }) {
  const baum = useProjekt((s) => s.baum)
  const halter = useRef<HTMLDivElement>(null)
  const ansicht = useRef<Ansicht | null>(null)
  const [stand, setStand] = useState({ seite: 0, seiten: 0, prozent: 100 })
  const [fehler, setFehler] = useState('')
  const zuletzt = useRef<Uint8Array | null>(null)
  useEffect(() => {
    ansicht.current = new Ansicht(halter.current!, { stand: setStand, doppelklick: () => {} })
    return () => { ansicht.current?.schliessen(); zuletzt.current = null }
  }, [])
  useEffect(() => {
    let weg = false
    inhalt(projektPfad(), pfad).then(async (b) => {
      const alt = zuletzt.current
      // PDF.js übernimmt den Speicher, deshalb eine Kopie zum Vergleichen behalten.
      if (weg || (alt && alt.length === b.length && alt.every((x, i) => x === b[i]))) return
      zuletzt.current = b.slice()
      await ansicht.current?.zeigen(b)
      setFehler('')
    }).catch((e) => !weg && setFehler(`Dieses PDF lässt sich nicht anzeigen: ${e?.message ?? e}`))
    return () => { weg = true }
  }, [pfad, baum])
  return (
    <div className="vorschau">
      <div className="leiste">
        {stand.seiten > 0 && <span>Seite {stand.seite} von {stand.seiten}</span>}
        <span className="fuellung" />
        <Zoom prozent={stand.prozent} zoomen={(f) => ansicht.current?.zoomen(f)} breite={() => ansicht.current?.breite()} />
      </div>
      <div className="flaeche pdf"><div className="halter" ref={halter} />{fehler && <p className="schlecht" role="alert">{fehler}</p>}</div>
    </div>
  )
}

function Tabelle({ pfad, umschalter }: { pfad: string; umschalter: React.ReactNode }) {
  const baum = useProjekt((s) => s.baum)
  const [zeilen, setZeilen] = useState<string[][]>([])
  useEffect(() => {
    let weg = false
    inhalt(projektPfad(), pfad).then((b) => {
      // Excel speichert CSV oft noch in der alten Windows-Kodierung.
      let text: string
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { text = new TextDecoder('windows-1252').decode(b) }
      if (!weg) setZeilen(csvLesen(text))
    }).catch((e) => !weg && melden(e))
    return () => { weg = true }
  }, [pfad, baum])
  const [kopf, ...rest] = zeilen
  const spalten = zeilen.reduce((n, z) => Math.max(n, z.length), 0)
  return (
    <div className="vorschau">
      <div className="leiste">
        {umschalter}
        <span>{rest.length} Zeilen, {spalten} Spalten{rest.length > ZEILEN && `, gezeigt werden die ersten ${ZEILEN}`}</span>
      </div>
      <div className="flaeche tabelle">
        <table>
          <thead><tr><th />{Array.from({ length: spalten }, (_, i) => <th key={i}>{kopf?.[i]}</th>)}</tr></thead>
          <tbody>{rest.slice(0, ZEILEN).map((z, n) => <tr key={n}><th>{n + 2}</th>{Array.from({ length: spalten }, (_, i) => <td key={i}>{z[i]}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}

export function DateiReiter(props: IDockviewPanelProps<{ pfad: string }>) {
  const { pfad } = props.params
  const [alsText, setAlsText] = useState(false)
  const art = vorschauArt(pfad)
  const umschalter = auchText(pfad) && (
    <span className="umschalter" role="group" aria-label="Ansicht">
      <button className="knopf" aria-pressed={!alsText} onClick={() => setAlsText(false)}>Vorschau</button>
      <button className="knopf" aria-pressed={alsText} onClick={() => setAlsText(true)}>Text</button>
    </span>
  )
  if (art === 'pdf') return <Pdf pfad={pfad} />
  if (art && !alsText) return art === 'bild' ? <Bild pfad={pfad} umschalter={umschalter} /> : <Tabelle pfad={pfad} umschalter={umschalter} />
  if (!art) return <EditorReiter {...props} />
  return <div className="vorschau"><div className="leiste">{umschalter}</div><div className="flaeche text"><EditorReiter {...props} /></div></div>
}
