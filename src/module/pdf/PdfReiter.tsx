import { downloadDir } from '@tauri-apps/api/path'
import { save } from '@tauri-apps/plugin-dialog'
import 'pdfjs-dist/web/pdf_viewer.css'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { bereichZeigen, useAbgedockt, useSichtbar } from '../../app/anordnung'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { dokument, useDokumente } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { einrichten, useKompilieren } from '../kompilieren/kompilieren'
import { useProjekt } from '../projekt/projekt'
import { Ansicht, KEIN_FUND } from './ansicht'
import { abdocken, blatt, imFenster, markieren, useStand, wuenschen } from './fenster'
import { PdfSuche, suchtaste } from './PdfSuche'

const projektPfad = () => useProjekt.getState().projekt!.pfad

/** Zeigt die Zeile mit dem Cursor im PDF. `leise` nach einem Doppelklick: ohne Meldung, und nur wenn das PDF zu sehen ist. */
export async function cursorImPdf(leise = false) {
  if (imFenster) return wuenschen({ art: 'cursor' })
  const { aktiv } = useDokumente.getState()
  const { haupt } = useKompilieren.getState()
  const view = dokument(aktiv)?.view
  if (leise && !useSichtbar.getState().pdf) return
  if (!view || !haupt || !useStand.getState().seiten) return leise ? undefined : melden('Dafür braucht es eine geöffnete LaTeX-Datei und ein fertiges PDF.')
  const zeile = view.state.doc.lineAt(view.state.selection.main.head).number
  const stelle = await rust.zumPdf(projektPfad(), haupt, aktiv, zeile)
  if (!stelle) return leise ? undefined : melden('Zu dieser Zeile gibt es keine Stelle im PDF. Kompiliere noch mal, falls sie neu ist.')
  // Ein Doppelklick im Text soll kein Fenster über den Text holen.
  if (!leise || !useAbgedockt.getState().pdf) bereichZeigen('pdf')
  markieren(stelle)
}

async function herunterladen() {
  const { haupt } = useKompilieren.getState()
  if (!haupt) return
  const name = haupt.split('/').pop()!.replace(/\.[^.]+$/, '') + '.pdf'
  const ordner = await downloadDir().catch(() => '')
  const ziel = await save({ title: 'PDF speichern', defaultPath: ordner ? `${ordner}\\${name}` : name, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
  if (!ziel) return
  await rust.pdfExportieren(projektPfad(), haupt, ziel)
  melden(`Gespeichert: ${ziel}`)
}

async function klickImPdf(seite: number, x: number, y: number) {
  const { haupt } = useKompilieren.getState()
  const ziel = haupt && (await rust.zumText(projektPfad(), haupt, seite, x, y))
  if (!ziel) return
  if (imFenster) wuenschen({ art: 'springen', pfad: ziel.pfad, zeile: ziel.zeile })
  else await springen(ziel.pfad, ziel.zeile)
}

function Leer() {
  const { tex, einrichten: dabei, schritt, fehler, laeuft, haupt } = useKompilieren()
  if (tex === undefined) return null
  if (dabei) return <div className="leer pdf"><p role="status">{schritt} …</p><p><small>Das dauert einige Minuten. Du kannst solange schreiben.</small></p></div>
  if (tex === null)
    return (
      <div className="leer pdf">
        <p>Zum Erzeugen von PDFs braucht Texwell einmal LaTeX. Der Download ist rund 400 MB groß.</p>
        {fehler && <p className="schlecht" role="alert">{fehler}</p>}
        <button className="knopf haupt" onClick={() => (imFenster ? wuenschen({ art: 'einrichten' }) : void einrichten())}>LaTeX einrichten</button>
      </div>
    )
  return <div className="leer pdf"><p>{laeuft ? 'Dein PDF entsteht …' : haupt ? 'Hier erscheint dein PDF, sobald du kompilierst.' : 'Hier erscheint dein PDF. Dafür braucht das Projekt eine Datei mit \\documentclass.'}</p></div>
}

const useSuche = create(() => ({ offen: false }))
export const sucheOeffnen = () => useSuche.setState({ offen: true })

/** Seitenzahl, steht gleich neben dem Reiter. */
export function PdfSeite() {
  const { seite, seiten } = useStand()
  const [eingabe, setEingabe] = useState<string | null>(null)
  const blaettern = () => {
    if (eingabe !== null) blatt.ansicht?.blaettern(Number(eingabe))
    setEingabe(null)
  }
  return seiten > 0 && (
    <div className="pdf-kopf">
      <input aria-label="Seite" value={eingabe ?? seite} onChange={(e) => setEingabe(e.target.value)} onBlur={blaettern} onKeyDown={(e) => e.key === 'Enter' && blaettern()} />
      <span>von {seiten}</span>
    </div>
  )
}

export function PdfWerkzeuge() {
  const { seiten, prozent } = useStand()
  const suche = useSuche((s) => s.offen)
  const laeuft = useKompilieren((s) => s.laeuft)
  return seiten > 0 && (
    <div className="pdf-kopf">
      <button className="knopf" aria-expanded={suche} title="Im PDF suchen (Strg+F)" aria-label="Im PDF suchen" onClick={() => useSuche.setState({ offen: !suche })}><Symbol name="lupe" /></button>
      <button className="knopf" title="Zeile mit dem Cursor im PDF zeigen (Alt+Eingabe oder Doppelklick im Text). Ein Doppelklick im PDF springt zurück." aria-label="Cursor im PDF zeigen" onClick={() => void cursorImPdf().catch(melden)}><Symbol name="ziel" /></button>
      <button className="knopf" disabled={laeuft} title={laeuft ? 'Das PDF entsteht gerade neu' : 'PDF herunterladen'} aria-label="PDF herunterladen" onClick={() => void herunterladen().catch(melden)}><Symbol name="laden" /></button>
      <button className="knopf" title="Kleiner (Strg und Mausrad)" aria-label="Kleiner" onClick={() => blatt.ansicht?.zoomen(1 / 1.15)}><Symbol name="minus" groesse={13} /></button>
      <span className="zahl">{prozent} %</span>
      <button className="knopf" title="Größer (Strg und Mausrad)" aria-label="Größer" onClick={() => blatt.ansicht?.zoomen(1.15)}><Symbol name="neu" groesse={13} /></button>
      <button className="knopf" title="An die Breite anpassen" aria-label="An die Breite anpassen" onClick={() => blatt.ansicht?.breite()}><Symbol name="breite" /></button>
      {imFenster
        ? <button className="knopf" title="Zurück in Texwell legen" aria-label="PDF andocken" onClick={() => wuenschen({ art: 'andocken' })}><Symbol name="andocken" /></button>
        : <button className="knopf" title="In einem eigenen Fenster zeigen, etwa auf einem zweiten Bildschirm" aria-label="PDF abdocken" onClick={() => void abdocken().catch(melden)}><Symbol name="abdocken" /></button>}
    </div>
  )
}

/** Im Hauptfenster leer, solange das PDF ein eigenes Fenster hat. */
export const PdfReiter = () => useAbgedockt((s) => s.pdf) ? null : <Blatt />

function Blatt() {
  const halter = useRef<HTMLDivElement>(null)
  const { pdfNr, haupt } = useKompilieren()
  const { seiten } = useStand()
  const suche = useSuche((s) => s.offen)
  const setSuche = (offen: boolean) => useSuche.setState({ offen })
  const [fund, setFund] = useState(KEIN_FUND)

  useEffect(() => {
    // Das Hauptfenster kennt Seite und Ort auch dann, wenn das PDF ein eigenes Fenster hat.
    let uhr: ReturnType<typeof setTimeout> | undefined
    const projekt = projektPfad()
    const berichten = () => {
      if (imFenster) uhr ??= setTimeout(() => { uhr = undefined; wuenschen({ art: 'stand', stand: useStand.getState(), ort: a.ort() }) }, 150)
    }
    const a = new Ansicht(halter.current!, { stand: (s) => { useStand.setState(s); berichten() }, doppelklick: (...a) => void klickImPdf(...a).catch(melden), fund: setFund, ort: berichten }, blatt.ort)
    blatt.ansicht = a
    return () => {
      clearTimeout(uhr)
      if (useProjekt.getState().projekt?.pfad === projekt) blatt.ort = a.ort() ?? blatt.ort
      a.schliessen()
      blatt.ansicht = null
      useStand.setState({ seite: 0, seiten: 0 })
    }
  }, [])

  useEffect(() => {
    if (!pdfNr || !haupt) return
    let weg = false
    rust.pdf(projektPfad(), haupt).then((b) => (weg ? undefined : blatt.ansicht?.zeigen(b))).catch((e) => !weg && melden(`Das PDF lässt sich nicht anzeigen: ${e?.message ?? e}`))
    return () => { weg = true }
  }, [pdfNr, haupt])

  return (
    <div className="pdf-reiter" onKeyDown={suchtaste(() => setSuche(true))}>
      {suche && seiten > 0 && <PdfSuche ansicht={() => blatt.ansicht} fund={fund} schliessen={() => setSuche(false)} />}
      <div className="blatt">
        <div className="halter" ref={halter} />
        {!seiten && <Leer />}
      </div>
    </div>
  )
}
