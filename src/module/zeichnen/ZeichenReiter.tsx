// Eine SVG-Datei zum Bearbeiten. Gespeichert wird über das Dokument des Editors:
// So gelten Autosave, Konflikterkennung, Rückgängig und Entwürfe auch hier.
import type { IDockviewPanelProps } from 'dockview-react'
import { useEffect, useRef, useState } from 'react'
import { reiterSchliessen } from '../../app/anordnung'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { Dokument, useDokumente } from '../editor/dokumente'
import { Dokumentbalken } from '../editor/EditorReiter'
import { useProjekt } from '../projekt/projekt'
import { Zoom } from '../vorschau/Zoom'
import { WERKZEUGE, Zeichenflaeche, type Pfeil, type Stand, type Werkzeug } from './flaeche'
import { runden, STRICHE, type Strich } from './svg'
import { fragen } from '../../gemeinsam/Frage'
import { alsPdf, pdfAblage, zeigenAls } from './zeichnen'

const SCHRIFTEN = { 'Arial, Helvetica, sans-serif': 'Arial', "'Times New Roman', Times, serif": 'Times', "'Cambria Math', Cambria, serif": 'Cambria', 'Consolas, monospace': 'Consolas' }
const PFEILE: Record<Pfeil, string> = { keiner: 'Kein Pfeil', ende: 'Pfeil am Ende', anfang: 'Pfeil am Anfang', beide: 'Beide Enden' }

/** Zahlenfeld, das erst mit Eingabe, Pfeilen oder beim Verlassen gilt. */
function Zahl({ name, wert, setzen, einheit, min = 0, schritt = 0.5 }: { name: string; wert: number; setzen: (n: number) => void; einheit: string; min?: number; schritt?: number }) {
  const [eingabe, setEingabe] = useState<string | null>(null)
  const los = (text = eingabe) => {
    const n = Number(text?.replace(',', '.'))
    if (text?.trim() && Number.isFinite(n) && n >= min && n !== wert) setzen(n)
    setEingabe(null)
  }
  return (
    <span className="zahlfeld">
      <input
        aria-label={name} title={name} inputMode="decimal" value={eingabe ?? String(wert).replace('.', ',')} onChange={(e) => setEingabe(e.target.value)} onBlur={() => los()} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') los()
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          los(String(Math.max(min, runden((Number((eingabe ?? String(wert)).replace(',', '.')) || 0) + (e.key === 'ArrowUp' ? schritt : -schritt), 2))))
        }}
      />
      <small>{einheit}</small>
    </span>
  )
}

function Farbe({ name, wert, setzen }: { name: string; wert: string | null; setzen: (f: string | null) => void }) {
  const letzte = useRef('#4a90d9')
  if (wert) letzte.current = wert
  return (
    <span className="farbe">
      <button className="knopf" aria-pressed={wert !== null} title={wert === null ? `${name} einschalten` : `Keine ${name}`} onClick={() => setzen(wert === null ? letzte.current : null)}>{name}</button>
      <input type="color" aria-label={`Farbe der ${name}`} title={`Farbe der ${name}`} data-keine={wert === null || undefined} value={wert ?? letzte.current} onChange={(e) => setzen(e.target.value)} />
    </span>
  )
}

const adresse = async (projekt: string, pfad: string, verweis: string) => {
  const teile = pfad.split('/').slice(0, -1)
  for (const t of decodeURI(verweis).split(/[\\/]/)) if (t === '..') teile.pop(); else if (t !== '.') teile.push(t)
  const ziel = teile.join('/'), art = ziel.split('.').pop()!.toLowerCase()
  const b = new Blob([(await rust.dateiRoh(projekt, ziel)) as BlobPart], { type: `image/${art === 'jpg' ? 'jpeg' : art === 'svg' ? 'svg+xml' : art}` })
  return new Promise<string>((ok, nein) => { const l = new FileReader(); l.onload = () => ok(l.result as string); l.onerror = nein; l.readAsDataURL(b) })
}

/** PDFs, deren Umwandlung der Nutzer in dieser Sitzung zugestimmt hat. */
const gefragt = new Set<string>()

export function ZeichenReiter({ params, umschalter }: IDockviewPanelProps<{ pfad: string }> & { umschalter: React.ReactNode }) {
  const { pfad } = params
  const istPdf = /\.pdf$/i.test(pfad)
  const offen = useDokumente((s) => s.offen[pfad]?.zustand ?? 'sauber') !== 'sauber'
  const [speichert, setSpeichert] = useState(false)
  const halter = useRef<HTMLDivElement>(null)
  const flaeche = useRef<Zeichenflaeche | null>(null)
  const textfeld = useRef<HTMLInputElement>(null)
  const [dok, setDok] = useState<Dokument | null>(null)
  const [stand, setStand] = useState<Stand | null>(null)
  const [fehler, setFehler] = useState('')
  const [druckt, setDruckt] = useState(false)

  useEffect(() => {
    const projekt = useProjekt.getState().projekt!.pfad
    let weg = false, abmelden = () => {}
    Dokument.oeffnen(projekt, pfad, istPdf ? pdfAblage : undefined).then((d) => {
      if (weg) return
      d.vonHand(true)
      const schritt = (tun: () => boolean) => () => { f.abschliessen(); tun() }
      const f = (flaeche.current = new Zeichenflaeche(halter.current!, {
        stand: setStand,
        geaendert: (text) => d.ersetzen(text),
        bild: (verweis) => adresse(projekt, pfad, verweis),
        rueckgaengig: schritt(d.rueckgaengig),
        wiederholen: schritt(d.wiederholen),
        textBearbeiten: () => setTimeout(() => { textfeld.current?.focus(); textfeld.current?.select() }),
      }))
      const laden = () => {
        try { f.laden(d.text); setFehler('') } catch (e) { setFehler((e as Error).message) }
      }
      laden()
      f.werkzeugWaehlen('auswahl')
      d.beobachter.add(laden)
      abmelden = () => { f.abschliessen(); d.beobachter.delete(laden); d.vonHand(false); f.schliessen(); flaeche.current = null }
      setDok(d)
      halter.current!.focus({ preventScroll: true })
    }).catch((e) => {
      if (weg) return
      melden(`${pfad}: ${e?.message ?? e}`)
      // Ein PDF kann inzwischen mehrere Seiten haben, ansehen lässt es sich trotzdem.
      if (istPdf) zeigenAls(pfad, 'vorschau')
      else reiterSchliessen(pfad)
    })
    return () => { weg = true; abmelden() }
  }, [])

  const f = () => flaeche.current!
  const sichern = () => {
    if (!dok) return
    flaeche.current?.abschliessen()
    if (!dok.ungespeichert) return
    const tun = async () => { setSpeichert(true); await dok.speichern().finally(() => setSpeichert(false)) }
    if (!istPdf || gefragt.has(pfad)) return void tun().catch(melden)
    fragen({
      titel: `„${pfad.split('/').pop()}“ ändern?`,
      text: 'Deine Fassung ersetzt das PDF. Schrift ist darin nur noch als Form enthalten, Links gehen verloren. Brauchst du das Original noch, lege vorher im Dateibaum mit „Duplizieren“ eine Kopie an.',
      ja: 'Speichern',
      tun: async () => { gefragt.add(pfad); await tun() },
    })
  }
  const taste = (e: React.KeyboardEvent) => {
    if (e.type === 'keydown' && e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); return sichern() }
    if (!flaeche.current || fehler || (e.target as Element).matches('input:not([type=color]), select')) return
    // Leertaste und Eingabe bedienen auf einem Knopf den Knopf.
    if ((e.target as Element).matches('button') && [' ', 'Enter'].includes(e.key)) return
    else if (!f().taste(e.nativeEvent)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const speichern = () => {
    setDruckt(true)
    f().abschliessen()
    void alsPdf(pfad, () => f().zumDrucken()).catch(melden).finally(() => setDruckt(false))
  }
  const s = stand?.stil, kann = stand?.kann
  const einer = !!stand?.anzahl
  return (
    <div className="vorschau zeichnen" onKeyDown={taste} onKeyUp={taste}>
      <div className="leiste">
        {umschalter}
        <span className="fuellung" />
        <button className={`knopf speichern ${offen ? 'zweit' : ''}`} disabled={!offen || speichert} title="In die Datei speichern (Strg+S)" onClick={() => { sichern(); halter.current!.focus() }}>{speichert ? 'Speichert …' : 'Speichern'}</button>
        {stand && !fehler && !istPdf && <button className="knopf" disabled={druckt} title="Speichert die Zeichnung als PDF daneben, zum Einbinden mit \includegraphics" onClick={speichern}><Symbol name="laden" />{druckt ? 'Speichert …' : 'Als PDF'}</button>}
        {stand && <Zoom prozent={stand.prozent} zoomen={(x) => f().zoomen(x)} breite={() => f().einpassen()} />}
      </div>
      <div className="arbeit">
        <div className="werkzeuge" role="toolbar" aria-label="Werkzeuge" hidden={!!fehler}>
          {(Object.keys(WERKZEUGE) as Werkzeug[]).map((w) => (
            <button key={w} className="knopf" aria-pressed={stand?.werkzeug === w} aria-label={WERKZEUGE[w][0]} title={`${WERKZEUGE[w][0]} (${WERKZEUGE[w][1].toUpperCase()})${w === 'vieleck' ? ': klicken für jeden Punkt, Doppelklick beendet, Klick auf den Anfang schließt' : ''}`} onClick={() => { f().werkzeugWaehlen(w); halter.current!.focus() }}><Symbol name={w} groesse={17} /></button>
          ))}
        </div>
        <div className="buehne" ref={halter} tabIndex={0} aria-label={`Zeichnung ${pfad}`} />
        {fehler && <p className="schlecht" role="alert">{fehler}</p>}
        {stand?.inGruppe && !fehler && <p className="hinweis">Du bearbeitest eine Gruppe. Ein Klick daneben verlässt sie.</p>}
      </div>
      {/* Unter der Fläche: Die Leiste ändert ihre Höhe, darüber würde sie die Zeichnung mitten im Ziehen verschieben. */}
      {stand && s && kann && !fehler && (
        <div className="optionen" role="toolbar" aria-label="Eigenschaften" onClick={(e) => (e.target as Element).closest('button') && halter.current!.focus()}>
          <div className="gruppe">
            {kann.fuellung && <Farbe name="Füllung" wert={s.fuellung} setzen={(fuellung) => f().einstellen({ fuellung })} />}
            <Farbe name="Linie" wert={s.linie} setzen={(linie) => f().einstellen({ linie })} />
            <Zahl name="Linienbreite" wert={s.breite} einheit="pt" schritt={0.25} setzen={(breite) => f().einstellen({ breite })} />
            <select aria-label="Art der Linie" value={s.strich} onChange={(e) => f().einstellen({ strich: e.target.value as Strich })}>{Object.entries(STRICHE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            {kann.pfeil && <select aria-label="Pfeilspitzen" value={s.pfeil} onChange={(e) => f().einstellen({ pfeil: e.target.value as Pfeil })}>{Object.entries(PFEILE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
            {kann.ecken && <label title="Rundung der Ecken">Ecken <Zahl name="Rundung der Ecken" wert={s.ecken} einheit="pt" schritt={1} setzen={(ecken) => f().einstellen({ ecken })} /></label>}
          </div>
          <label className="gruppe" title="Deckkraft: 100 % deckt ganz, 0 % ist durchsichtig">Deckkraft <input type="range" aria-label="Deckkraft" min={0} max={100} value={Math.round(s.deckkraft * 100)} onChange={(e) => f().einstellen({ deckkraft: Number(e.target.value) / 100 })} /> <small>{Math.round(s.deckkraft * 100)} %</small></label>
          {kann.text && (
            <div className="gruppe">
              {kann.textinhalt && <input ref={textfeld} className="textinhalt" aria-label="Text" value={s.text} spellCheck={false} onChange={(e) => f().einstellen({ text: e.target.value })} onKeyDown={(e) => ['Enter', 'Escape'].includes(e.key) && halter.current!.focus()} />}
              <select aria-label="Schriftart" value={Object.keys(SCHRIFTEN).find((k) => s.schriftart.replaceAll('"', "'").includes(k.split(',')[0])) ?? ''} onChange={(e) => f().einstellen({ schriftart: e.target.value })}>
                {!Object.keys(SCHRIFTEN).some((k) => s.schriftart.replaceAll('"', "'").includes(k.split(',')[0])) && <option value="">{s.schriftart.split(',')[0].replace(/['"]/g, '')}</option>}
                {Object.entries(SCHRIFTEN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
              <Zahl name="Schriftgröße" wert={s.schrift} einheit="pt" min={0.5} schritt={1} setzen={(schrift) => f().einstellen({ schrift })} />
            </div>
          )}
          {einer && (
            <div className="gruppe">
              <button className="knopf" title="Verdoppeln (Strg+D)" onClick={() => f().verdoppeln()}>Verdoppeln</button>
              <button className="knopf" title="Nach vorn (Pos1)" aria-label="Nach vorn" onClick={() => f().nachVorn()}><Symbol name="vorn" /></button>
              <button className="knopf" title="Nach hinten (Ende)" aria-label="Nach hinten" onClick={() => f().nachHinten()}><Symbol name="hinten" /></button>
              {stand.anzahl > 1 && <button className="knopf" title="Gruppieren (Strg+G)" onClick={() => f().gruppieren()}>Gruppieren</button>}
              {kann.gruppe && <button className="knopf" title="Gruppe auflösen (Strg+Umschalt+G). Mit einem Doppelklick bearbeitest du Teile, ohne sie aufzulösen." onClick={() => f().gruppeAufloesen()}>Auflösen</button>}
              <button className="knopf" title="Löschen (Entf)" aria-label="Löschen" onClick={() => f().loeschen()}><Symbol name="weg" /></button>
            </div>
          )}
          <div className="gruppe">
            <span>Seite</span>
            <Zahl name="Breite der Seite" wert={runden(stand.seite.breite, 2)} einheit="×" schritt={1} min={0.1} setzen={(b) => f().seiteAendern(b, stand.seite.hoehe)} />
            <Zahl name="Höhe der Seite" wert={runden(stand.seite.hoehe, 2)} einheit="mm" schritt={1} min={0.1} setzen={(h) => f().seiteAendern(stand.seite.breite, h)} />
            <button className="knopf zweit" title="Macht die Seite genau so groß wie die Zeichnung" onClick={() => f().anInhaltAnpassen() || melden('Die Zeichnung ist noch leer.')}>An Inhalt anpassen</button>
          </div>
        </div>
      )}
      {dok && <Dokumentbalken dok={dok} pfad={pfad} />}
    </div>
  )
}
