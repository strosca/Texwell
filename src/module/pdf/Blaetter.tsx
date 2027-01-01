// Ein PDF zum Durchblättern, eine Seite zugleich. Für Vorschauen, der große Betrachter ist ansicht.ts.
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import { pdfBibliothek } from './ansicht'

export function Blaetter({ pdf, beiSeiten, className = '' }: { pdf: Uint8Array; beiSeiten?: (seiten: number) => void; className?: string }) {
  const halter = useRef<HTMLDivElement>(null)
  const [buch, setBuch] = useState<PDFDocumentProxy | null>(null)
  const [nr, setNr] = useState(1)
  /** Zählt hoch, wenn sich die Größe ändert. Dann wird neu gezeichnet, sonst bliebe das Bild klein oder unscharf. */
  const [groesse, setGroesse] = useState(0)
  const [fehler, setFehler] = useState(false)
  const melden = useRef(beiSeiten)
  melden.current = beiSeiten

  useEffect(() => {
    let weg = false, zu = () => {}
    void pdfBibliothek().then(async ({ pdfjs, beilagen }) => {
      if (weg) return
      // PDF.js nimmt sich die Daten, deshalb eine Kopie.
      const aufgabe = pdfjs.getDocument({ data: pdf.slice(), ...beilagen })
      zu = () => void aufgabe.destroy()
      const neu = await aufgabe.promise
      if (weg) return
      setFehler(false)
      setBuch(neu)
      setNr((n) => Math.min(n, neu.numPages))
      melden.current?.(neu.numPages)
    }).catch(() => { if (!weg) setFehler(true) })
    return () => { weg = true; zu() }
  }, [pdf])

  useEffect(() => {
    let uhr = 0, erstes = true
    const waechter = new ResizeObserver(() => {
      if (erstes) { erstes = false; return }
      clearTimeout(uhr)
      uhr = window.setTimeout(() => setGroesse((g) => g + 1), 120)
    })
    waechter.observe(halter.current!)
    return () => { waechter.disconnect(); clearTimeout(uhr) }
  }, [])

  useEffect(() => {
    if (!buch) return
    let weg = false
    void (async () => {
      const seite = await buch.getPage(Math.min(nr, buch.numPages))
      const roh = seite.getViewport({ scale: 1 }), platz = halter.current
      if (weg || !platz) return
      const viewport = seite.getViewport({ scale: Math.min(4, Math.min(platz.clientWidth / roh.width, platz.clientHeight / roh.height) * devicePixelRatio) || 1 })
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) })
      await seite.render({ canvas, viewport }).promise
      // Erst tauschen, wenn gezeichnet ist. So flackert nichts.
      if (!weg) platz.replaceChildren(canvas)
    })().catch(() => {})
    return () => { weg = true }
  }, [buch, nr, groesse])

  const seiten = buch?.numPages ?? 0
  return (
    <div className={`blaetter ${className}`}>
      <div className="halter" ref={halter} />
      {fehler && <p className="leerstand">Das PDF lässt sich nicht anzeigen.</p>}
      {seiten > 1 && (
        <div className="blaettern">
          <button type="button" className="knopf" aria-label="Seite zurück" disabled={nr <= 1} onClick={() => setNr(nr - 1)}><Symbol name="klappe" className="links" /></button>
          <span>Seite {nr} von {seiten}</span>
          <button type="button" className="knopf" aria-label="Seite vor" disabled={nr >= seiten} onClick={() => setNr(nr + 1)}><Symbol name="klappe" className="rechts" /></button>
        </div>
      )}
    </div>
  )
}
