// Ein PDF oder Bild zuschneiden und Seiten weglassen. Die Datei ändert sich erst beim Speichern.
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { memo, useEffect, useRef, useState } from 'react'
import { reiterSchliessen } from '../../app/anordnung'
import { adresseFreigeben } from '../../gemeinsam/adresse'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Rahmen } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { Dokument, tasten, useDokumente } from '../editor/dokumente'
import { pdfBibliothek } from '../pdf/ansicht'
import { baumLaden } from '../projekt/projekt'
import { seiteMerken, useSeite, zeigenAls } from '../vorschau/ansichten'
import { exporte } from '../vorschau/export'
import { projektPfad, Speichern } from '../vorschau/Speichern'
import { Zoom } from '../vorschau/Zoom'
import { inPunkten } from './bild'
import { ordnen, RAND, schieben, schnittAblage, seiteDanach, type Schnitt } from './schnitt'

type Quelle = { pdf: PDFDocumentProxy } | { adresse: string }
const zeichnen = async (pdf: PDFDocumentProxy, nr: number, canvas: HTMLCanvasElement, breite: number) => {
  const seite = await pdf.getPage(nr)
  const gross = seite.getViewport({ scale: 1 })
  // Riesige Flächen kann der Browser nicht zeichnen.
  const scale = Math.min((breite * devicePixelRatio) / gross.width, 8000 / Math.max(gross.width, gross.height))
  const viewport = seite.getViewport({ scale })
  // Erst unsichtbar zeichnen, sonst blitzt beim Zoomen ein leeres Blatt auf.
  const neu = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) })
  await seite.render({ canvas: neu, viewport }).promise
  return () => { Object.assign(canvas, { width: neu.width, height: neu.height }); canvas.getContext('2d')!.drawImage(neu, 0, 0) }
}

/** Kleine Seite am Rand. Gezeichnet wird sie erst, wenn sie zu sehen ist. */
const Miniatur = memo(function Miniatur({ pdf, nr }: { pdf: PDFDocumentProxy; nr: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let weg = false
    const waechter = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      waechter.disconnect()
      void zeichnen(pdf, nr, canvas.current!, 96).then((zeigen) => weg || zeigen(), () => {})
    }, { rootMargin: '200px' })
    waechter.observe(canvas.current!)
    return () => { weg = true; waechter.disconnect() }
  }, [pdf, nr])
  return <canvas ref={canvas} />
})

const GRIFFE = ['nw', 'n', 'no', 'o', 'so', 's', 'sw', 'w'] as const
const mm = (pt: number) => (pt * 25.4 / 72).toLocaleString('de-DE', { maximumFractionDigits: 1 })

export function ZuschneidenReiter({ pfad, umschalter }: { pfad: string; umschalter: React.ReactNode }) {
  const istPdf = /\.pdf$/i.test(pfad)
  const { seite, seiten } = useSeite(pfad)
  const zustand = useDokumente((s) => s.offen[pfad]?.zustand)
  const [runde, setRunde] = useState(0)
  const [dok, setDok] = useState<Dokument | null>(null)
  const [schnitt, setSchnitt] = useState<Schnitt | null>(null)
  const [quelle, setQuelle] = useState<Quelle | null>(null)
  const [masse, setMasse] = useState({ b: 0, h: 0 })
  const [platz, setPlatz] = useState({ b: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  /** Rahmen, während die Maus gedrückt ist. */
  const [zieht, setZieht] = useState<Rahmen | null>(null)
  const huelle = useRef<HTMLDivElement>(null), flaeche = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), leiste = useRef<HTMLDivElement>(null)
  const zuletzt = useRef(1)

  // Dokument mit dem Zuschnitt. Nach dem Speichern beginnt es neu, weil Seiten und Maße dann andere sind.
  useEffect(() => {
    let weg = false, abmelden = () => {}
    Dokument.oeffnen(projektPfad(), pfad, schnittAblage).then((d) => {
      if (weg) return
      d.vonHand(true)
      const lesen = () => setSchnitt(JSON.parse(d.text))
      lesen()
      d.beobachter.add(lesen)
      abmelden = () => { d.beobachter.delete(lesen); d.vonHand(false); if (!d.ungespeichert) void d.schliessen(false) }
      setDok(d)
      huelle.current?.focus({ preventScroll: true })
    }).catch((e) => { if (!weg) { melden(e); zeigenAls(pfad, 'vorschau') } })
    return () => { weg = true; abmelden() }
  }, [pfad, runde])

  const stand = schnitt?.datei
  useEffect(() => {
    if (!stand) return
    let weg = false, aufraeumen = () => {}
    void (async () => {
      const bytes = await rust.dateiRoh(projektPfad(), pfad)
      if (weg) return
      if (!istPdf) {
        const adresse = URL.createObjectURL(new Blob([bytes], { type: /\.png$/i.test(pfad) ? 'image/png' : 'image/jpeg' }))
        aufraeumen = () => adresseFreigeben(adresse)
        return setQuelle({ adresse })
      }
      const { pdfjs, beilagen } = await pdfBibliothek()
      const aufgabe = pdfjs.getDocument({ data: bytes, ...beilagen })
      aufraeumen = () => void aufgabe.destroy()
      const pdf = await aufgabe.promise
      if (weg) return aufraeumen()
      seiteMerken(pfad, { seiten: pdf.numPages })
      setQuelle({ pdf })
    })().catch((e) => { if (!weg) { melden(`Diese Datei lässt sich nicht zuschneiden: ${e?.message ?? e}`); zeigenAls(pfad, 'vorschau') } })
    return () => { weg = true; setQuelle(null); aufraeumen() }
  }, [pfad, stand])

  // Der Zuschnitt passt nicht mehr, sobald die Datei eine andere ist.
  useEffect(() => {
    if (zustand === 'konflikt') { melden('Die Datei wurde außerhalb von Texwell geändert. Der Zuschnitt beginnt neu.'); void dok?.neuLaden().catch(melden) }
    if (zustand === 'geloescht') { melden(`„${pfad}“ gibt es nicht mehr.`); reiterSchliessen(pfad, true) }
    if (zustand === 'fehler') melden(useDokumente.getState().offen[pfad]?.fehler)
  }, [zustand])

  const pdf = quelle && 'pdf' in quelle ? quelle.pdf : null
  useEffect(() => {
    let weg = false
    if (pdf && seite <= pdf.numPages) void pdf.getPage(seite).then((s) => { const v = s.getViewport({ scale: 1 }); if (!weg) setMasse({ b: v.width, h: v.height }) }, melden)
    return () => { weg = true }
  }, [pdf, seite])
  const passend = masse.b && platz.b ? Math.min((platz.b - 40) / masse.b, (platz.h - 40) / masse.h, istPdf ? 4 : 1) : 1
  const gilt = Math.max(0.02, zoom ?? passend)
  const breite = masse.b * gilt, hoehe = masse.h * gilt
  useEffect(() => {
    if (!pdf || !breite || seite > pdf.numPages) return
    let weg = false
    void zeichnen(pdf, seite, canvas.current!, breite).then((zeigen) => weg || zeigen(), melden)
    return () => { weg = true }
  }, [pdf, seite, breite])

  const zoomen = (f: number) => setZoom(Math.min(12, Math.max(0.05, gilt * f)))
  const rad = useRef(zoomen)
  rad.current = zoomen
  useEffect(() => {
    const f = flaeche.current!
    const groesse = new ResizeObserver(() => f.clientWidth && setPlatz({ b: f.offsetWidth, h: f.offsetHeight }))
    groesse.observe(f)
    const drehen = (e: WheelEvent) => { if (e.ctrlKey) { e.preventDefault(); rad.current(e.deltaY < 0 ? 1.1 : 1 / 1.1) } }
    f.addEventListener('wheel', drehen, { passive: false })
    return () => { groesse.disconnect(); f.removeEventListener('wheel', drehen) }
  }, [])
  useEffect(() => { leiste.current?.querySelector(`[data-seite="${seite}"]`)?.scrollIntoView({ block: 'nearest' }) }, [seite, !!pdf])

  const aendern = (neu: Partial<Schnitt>) => dok?.ersetzen(JSON.stringify({ ...JSON.parse(dok.text), ...neu }))
  const rahmen = zieht ?? schnitt?.rahmen[seite] ?? null
  const rahmenSetzen = (r: Rahmen | null) => {
    if (!schnitt) return
    const { [seite]: _, ...rest } = schnitt.rahmen
    // Ein Rahmen um alles schneidet nichts ab.
    aendern({ rahmen: r && r.join() !== '0,0,1,1' ? { ...rest, [seite]: r } : rest })
  }
  const weg = schnitt?.weg ?? []
  const wegSetzen = (liste: number[]) => {
    const neu = [...new Set(liste)].sort((a, b) => a - b)
    if (neu.length >= seiten) return melden('Mindestens eine Seite muss bleiben.')
    aendern({ weg: neu })
  }
  const umschalten = (nr: number, bereich: boolean) => {
    const fort = !weg.includes(nr), [a, b] = bereich ? [Math.min(nr, zuletzt.current), Math.max(nr, zuletzt.current)] : [nr, nr]
    zuletzt.current = nr
    const betroffen = Array.from({ length: b - a + 1 }, (_, i) => a + i)
    wegSetzen(fort ? [...weg, ...betroffen] : weg.filter((n) => !betroffen.includes(n)))
  }
  const alle = Array.from({ length: seiten }, (_, i) => i + 1)

  const greifen = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !schnitt || weg.includes(seite)) return
    const blatt = e.currentTarget, k = blatt.getBoundingClientRect()
    const ort = (p: { clientX: number; clientY: number }) => [(p.clientX - k.left) / k.width, (p.clientY - k.top) / k.height] as const
    const griff = (e.target as HTMLElement).dataset.griff, alt = schnitt.rahmen[seite], [x0, y0] = ort(e)
    let neu: Rahmen | null = null
    blatt.setPointerCapture(e.pointerId)
    const bewegen = (p: PointerEvent) => {
      const [x, y] = ort(p)
      if (griff && alt) neu = ordnen([griff.includes('w') ? x : alt[0], griff[0] === 'n' ? y : alt[1], griff.endsWith('o') ? x : alt[2], griff[0] === 's' ? y : alt[3]])
      else if (griff === undefined && (e.target as HTMLElement).className === 'rahmen' && alt) neu = schieben(alt, x - x0, y - y0)
      else neu = ordnen([x0, y0, x, y])
      setZieht(neu)
    }
    const los = (p: PointerEvent) => {
      blatt.removeEventListener('pointermove', bewegen)
      blatt.removeEventListener('pointerup', los)
      blatt.removeEventListener('pointercancel', los)
      setZieht(null)
      if (p.type === 'pointerup' && neu && neu[2] - neu[0] > RAND && neu[3] - neu[1] > RAND) rahmenSetzen(neu)
    }
    blatt.addEventListener('pointermove', bewegen)
    blatt.addEventListener('pointerup', los)
    blatt.addEventListener('pointercancel', los)
  }

  const sichern = async () => {
    if (!dok?.ungespeichert) return
    const danach = seiteDanach(seite, weg), bleiben = seiten - weg.length
    await dok.speichern()
    if (dok.ungespeichert) return // der Grund steht schon unten
    await dok.schliessen(false)
    seiteMerken(pfad, { seiten: bleiben, seite: danach })
    setSchnitt(null)
    setZoom(null)
    setRunde((n) => n + 1)
    await baumLaden()
  }
  const taste = (e: React.KeyboardEvent) => {
    const t = e.key.toLowerCase(), pfeil = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[t]
    if (e.ctrlKey && t === 's') void sichern().then(() => tasten.gespeichert()).catch(melden)
    else if (e.ctrlKey && t === 'z' && !e.shiftKey) dok?.rueckgaengig()
    else if (e.ctrlKey && (t === 'y' || t === 'z')) dok?.wiederholen()
    else if (e.ctrlKey || e.altKey) return
    else if (t === 'pagedown' || t === 'pageup') seiteMerken(pfad, { seite: seite + (t === 'pagedown' ? 1 : -1) })
    else if ((t === 'escape' || t === 'delete') && schnitt?.rahmen[seite]) rahmenSetzen(null)
    else if (pfeil && schnitt?.rahmen[seite]) rahmenSetzen(schieben(schnitt.rahmen[seite], (pfeil[0] * (e.shiftKey ? 10 : 1)) / masse.b, (pfeil[1] * (e.shiftKey ? 10 : 1)) / masse.h))
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const r = rahmen ?? [0, 0, 1, 1]
  const punkte = inPunkten(r as Rahmen, masse.b, masse.h)
  const groesse = istPdf ? `${mm((r[2] - r[0]) * masse.b)} × ${mm((r[3] - r[1]) * masse.h)} mm` : `${punkte[2]} × ${punkte[3]} Bildpunkte`
  const fehlt = weg.includes(seite)
  return (
    <div className="vorschau zuschneiden" ref={huelle} tabIndex={-1} onKeyDown={taste}>
      <div className="leiste">
        {umschalter}
        <span className="fuellung" />
        <Zoom prozent={Math.round(gilt * 100)} zoomen={zoomen} breite={() => setZoom(null)} />
        <Speichern dok={dok} speichern={sichern} zusatz={rahmen ? 'ausschnitt' : 'kopie'} titel="Überschreibt die Datei mit dem Zuschnitt (Strg+S)" exporte={istPdf ? exporte(pfad, { rahmen: schnitt?.rahmen[seite] }) : []} />
      </div>
      <div className="arbeit">
        {istPdf && seiten > 1 && (
          <div className="seiten" ref={leiste} role="list" aria-label="Seiten">
            {pdf && alle.map((n) => (
              <div key={n} role="listitem" data-seite={n} className={`${n === seite ? 'aktiv' : ''} ${weg.includes(n) ? 'fehlt' : ''}`}>
                <button className="blatt" aria-label={`Seite ${n} zeigen`} onClick={() => seiteMerken(pfad, { seite: n })}><Miniatur pdf={pdf} nr={n} />{schnitt?.rahmen[n] && <i style={{ left: `${schnitt.rahmen[n][0] * 100}%`, top: `${schnitt.rahmen[n][1] * 100}%`, right: `${(1 - schnitt.rahmen[n][2]) * 100}%`, bottom: `${(1 - schnitt.rahmen[n][3]) * 100}%` }} />}</button>
                <button className="behalten" role="checkbox" aria-checked={!weg.includes(n)} aria-label={`Seite ${n} behalten`} title="Behalten oder weglassen. Mit Umschalt alle bis hierher." onClick={(e) => umschalten(n, e.shiftKey)}>{!weg.includes(n) && <Symbol name="haken" groesse={12} />}</button>
                <small>{n}</small>
              </div>
            ))}
          </div>
        )}
        <div className="flaeche" ref={flaeche}>
          {quelle && (
            <div className={`schnittblatt ${fehlt ? 'fehlt' : ''}`} style={{ width: breite || undefined, height: hoehe || undefined }} onPointerDown={greifen}>
              {'adresse' in quelle
                ? <img src={quelle.adresse} alt={pfad} draggable={false} onLoad={(e) => setMasse({ b: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => { melden('Dieses Bild ist beschädigt.'); zeigenAls(pfad, 'vorschau') }} />
                : <canvas ref={canvas} />}
              {!fehlt && rahmen && (
                <div className="schatten">
                  <div className="rahmen" style={{ left: `${rahmen[0] * 100}%`, top: `${rahmen[1] * 100}%`, width: `${(rahmen[2] - rahmen[0]) * 100}%`, height: `${(rahmen[3] - rahmen[1]) * 100}%` }} />
                </div>
              )}
              {!fehlt && rahmen && GRIFFE.map((g) => <i key={g} className="griff" data-griff={g} style={{ left: `${(g.endsWith('w') ? rahmen[0] : g.endsWith('o') ? rahmen[2] : (rahmen[0] + rahmen[2]) / 2) * 100}%`, top: `${(g[0] === 'n' ? rahmen[1] : g[0] === 's' ? rahmen[3] : (rahmen[1] + rahmen[3]) / 2) * 100}%` }} />)}
            </div>
          )}
        </div>
      </div>
      <div className="optionen" role="toolbar" aria-label="Zuschnitt">
        {fehlt ? <span>Seite {seite} fällt beim Speichern weg.</span> : rahmen ? <span className="zahl">{groesse}</span> : <span>Ziehe einen Rahmen um den Teil, der bleiben soll.</span>}
        {!fehlt && rahmen && <button className="knopf" title="Esc" onClick={() => rahmenSetzen(null)}>Rahmen entfernen</button>}
        {!fehlt && rahmen && seiten > 1 && <button className="knopf" title="Schneidet jede Seite an derselben Stelle zu" onClick={() => aendern({ rahmen: Object.fromEntries(alle.map((n) => [n, rahmen])) })}>Rahmen für alle Seiten</button>}
        <span className="fuellung" />
        {seiten > 1 && <>
          <span>{seiten - weg.length} von {seiten} Seiten bleiben</span>
          <button className="knopf zweit" disabled={weg.length === seiten - 1 && !fehlt} title="Alle anderen Seiten fallen weg" onClick={() => wegSetzen(alle.filter((n) => n !== seite))}>Nur Seite {seite} behalten</button>
          <button className="knopf" disabled={!weg.length} onClick={() => aendern({ weg: [] })}>Alle behalten</button>
        </>}
      </div>
    </div>
  )
}
