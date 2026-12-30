// Inhalt eines Datei-Reiters: Editor für Text, sonst eine Vorschau. SVG und CSV können beides.
import type { IDockviewPanelProps } from 'dockview-react'
import { useEffect, useRef, useState } from 'react'
import { adresseFreigeben } from '../../gemeinsam/adresse'
import { melden } from '../../gemeinsam/meldung'
import { Symbol } from '../../gemeinsam/Symbol'
import { EditorReiter } from '../editor/EditorReiter'
import { Ansicht, KEIN_FUND } from '../pdf/ansicht'
import { PdfSuche, suchtaste } from '../pdf/PdfSuche'
import { useProjekt } from '../projekt/projekt'
import { ZeichenReiter } from '../zeichnen/ZeichenReiter'
import { ZuschneidenReiter } from '../zuschneiden/ZuschneidenReiter'
import { Klappmenue } from '../../gemeinsam/Klappmenue'
import { seiteMerken, seitenstand, useAnsicht, useSeite, wechseln, type Ansichtsart } from './ansichten'
import { exporte } from './export'
import { auchText, bildAdresse, inhalt, schneidbar, vorschauArt } from './art'
import { csvLesen } from './csv'
import { Zoom } from './Zoom'

const ZEILEN = 2000
const Exportieren = ({ pfad }: { pfad: string }) => <Klappmenue className="knopf" title="Als PDF oder SVG an einen anderen Ort speichern" eintraege={exporte(pfad)}><Symbol name="laden" />Exportieren</Klappmenue>
const projektPfad = () => useProjekt.getState().projekt!.pfad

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
      (a) => { adresse = a; if (weg) adresseFreigeben(a); else setBild({ adresse: a, fehler: '' }) },
      (e) => !weg && setBild({ adresse: '', fehler: String(e) }),
    )
    return () => { weg = true; if (adresse) adresseFreigeben(adresse) }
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
        {/\.svg$/i.test(pfad) && <Exportieren pfad={pfad} />}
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

function Pdf({ pfad, umschalter }: { pfad: string; umschalter: React.ReactNode }) {
  const baum = useProjekt((s) => s.baum)
  const halter = useRef<HTMLDivElement>(null)
  const ansicht = useRef<Ansicht | null>(null)
  const [stand, setStand] = useState({ seite: 0, seiten: 0, prozent: 100 })
  const [fehler, setFehler] = useState('')
  const [suche, setSuche] = useState(false)
  const [fund, setFund] = useState(KEIN_FUND)
  const zuletzt = useRef<Uint8Array | null>(null)
  useEffect(() => {
    // Zurück aus einer anderen Ansicht geht es auf derselben Seite weiter.
    let anfang = seitenstand(pfad).seite
    const merken = (s: typeof stand) => {
      setStand(s)
      if (!s.seiten) return
      if (anfang > 1) { const ziel = Math.min(anfang, s.seiten); anfang = 1; ansicht.current?.blaettern(ziel) }
      else seiteMerken(pfad, { seiten: s.seiten, seite: s.seite })
    }
    ansicht.current = new Ansicht(halter.current!, { stand: merken, doppelklick: () => {}, fund: setFund })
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
    <div className="vorschau" onKeyDown={suchtaste(() => setSuche(true))}>
      <div className="leiste">
        {umschalter}
        {stand.seiten > 0 && <span>Seite {stand.seite} von {stand.seiten}</span>}
        <span className="fuellung" />
        {stand.seiten > 0 && <Exportieren pfad={pfad} />}
        <button className="knopf" aria-expanded={suche} title="Im PDF suchen (Strg+F)" aria-label="Im PDF suchen" onClick={() => setSuche(!suche)}><Symbol name="lupe" /></button>
        <Zoom prozent={stand.prozent} zoomen={(f) => ansicht.current?.zoomen(f)} breite={() => ansicht.current?.breite()} />
      </div>
      {suche && stand.seiten > 0 && <PdfSuche ansicht={() => ansicht.current} fund={fund} schliessen={() => setSuche(false)} />}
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

const NAMEN: Record<Ansichtsart, string> = { vorschau: 'Vorschau', zuschneiden: 'Zuschneiden', zeichnen: 'Zeichnen', text: 'Text' }

export function DateiReiter(props: IDockviewPanelProps<{ pfad: string }>) {
  const { pfad } = props.params
  const ansicht = useAnsicht((s) => s[pfad]) ?? 'vorschau'
  const art = vorschauArt(pfad)
  const arten: Ansichtsart[] = art === 'pdf' ? ['vorschau', 'zuschneiden', 'zeichnen'] : schneidbar(pfad) ? ['vorschau', 'zuschneiden'] : /\.svg$/i.test(pfad) ? ['vorschau', 'zeichnen', 'text'] : ['vorschau', 'text']
  const { seite } = useSeite(pfad)
  const umschalter = (auchText(pfad) || schneidbar(pfad)) && (
    <span className="umschalter" role="group" aria-label="Ansicht">
      {arten.map((a) => <button key={a} className="knopf" aria-pressed={ansicht === a} onClick={() => wechseln(pfad, a)}>{NAMEN[a]}</button>)}
    </span>
  )
  if (!art) return <EditorReiter {...props} />
  if (ansicht === 'zuschneiden' && schneidbar(pfad)) return <ZuschneidenReiter key={pfad} pfad={pfad} umschalter={umschalter} />
  if (ansicht === 'zeichnen' && arten.includes('zeichnen')) return <ZeichenReiter key={art === 'pdf' ? `${pfad}#${seite}` : pfad} {...props} umschalter={umschalter} />
  if (art === 'pdf') return <Pdf key={pfad} pfad={pfad} umschalter={umschalter} />
  if (ansicht !== 'text') return art === 'bild' ? <Bild pfad={pfad} umschalter={umschalter} /> : <Tabelle pfad={pfad} umschalter={umschalter} />
  return <div className="vorschau"><div className="leiste">{umschalter}</div><div className="flaeche text"><EditorReiter {...props} /></div></div>
}
