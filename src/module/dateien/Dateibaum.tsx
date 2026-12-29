import { useEffect, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { dateiOeffnen, dateienUmbenannt, reiterSchliessen } from '../../app/anordnung'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Eintrag } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { projektEinstellen } from '../kompilieren/kompilieren'
import { ansichtUmbenannt } from '../vorschau/ansichten'
import { auchText, schneidbar, vorschauArt } from '../vorschau/art'
import { bearbeiten, neueZeichnung, zeichnungAnlegen } from '../zeichnen/zeichnen'
import { Suchfeld, Suchtreffer, useSuche } from '../suche/Suche'
import { baumLaden, projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'

const ZUG = 'application/x-texwell-pfad'
const ordnerVon = (pfad: string) => pfad.slice(0, Math.max(0, pfad.lastIndexOf('/')))
const verbinden = (ordner: string, name: string) => (ordner ? `${ordner}/${name}` : name)
const projektPfad = () => useProjekt.getState().projekt!.pfad

/** Welche Ordner offen sind, bleibt pro Projekt gemerkt. Am Anfang sind alle zu. */
function ordnerMerken(tun: (offen: string[]) => string[]) {
  void projekteinstellungenMerken({ ordner: tun(projekteinstellungen().ordner) }).catch(melden)
}
/** Klappt einen Ordner samt allen darüber auf, damit Neues darin zu sehen ist. */
export function ordnerZeigen(ordner: string) {
  if (!ordner) return
  const teile = ordner.split('/'), alle = teile.map((_, i) => teile.slice(0, i + 1).join('/'))
  if (alle.some((p) => !projekteinstellungen().ordner.includes(p))) ordnerMerken((o) => [...new Set([...o, ...alle])])
}

function neu(art: 'datei' | 'ordner', ordner: string) {
  fragen({
    titel: art === 'datei' ? 'Neue Datei' : 'Neuer Ordner',
    text: ordner ? `Im Ordner „${ordner}“` : undefined,
    eingabe: art === 'datei' ? 'kapitel.tex' : '',
    ja: 'Anlegen',
    tun: async (name) => {
      const pfad = verbinden(ordner, name)
      if (art === 'datei' && /\.svg$/i.test(name)) return zeichnungAnlegen(pfad)
      if (art === 'datei') await rust.dateiAnlegen(projektPfad(), pfad)
      else await rust.ordnerAnlegen(projektPfad(), pfad)
      await baumLaden()
      ordnerZeigen(ordnerVon(pfad))
      if (art === 'datei') dateiOeffnen(pfad)
    },
  })
}

async function verschieben(von: string, nach: string) {
  if (von === nach) return
  await allesSichern()
  await rust.umbenennen(projektPfad(), von, nach)
  ansichtUmbenannt(von, nach)
  dateienUmbenannt(von, nach)
  ordnerMerken((o) => o.map((p) => (p === von || p.startsWith(`${von}/`) ? nach + p.slice(von.length) : p)))
  ordnerZeigen(ordnerVon(nach))
  const { haupt } = projekteinstellungen()
  if (haupt && (haupt === von || haupt.startsWith(`${von}/`))) await projektEinstellen({ haupt: nach + haupt.slice(von.length) })
  await baumLaden()
}

const umbenennen = (e: Eintrag) =>
  fragen({
    titel: 'Umbenennen',
    eingabe: e.name,
    ja: 'Umbenennen',
    tun: async (name) => {
      if (name.includes('/')) throw 'Der Name darf keinen Schrägstrich enthalten.'
      await verschieben(e.pfad, verbinden(ordnerVon(e.pfad), name))
    },
  })

const loeschen = (e: Eintrag) =>
  fragen({
    titel: `„${e.name}“ löschen?`,
    text: `${e.kinder ? 'Der Ordner mit allen Dateien' : 'Die Datei'} landet im Papierkorb von Windows.`,
    ja: 'In den Papierkorb',
    tun: async () => {
      await allesSichern()
      await rust.papierkorb(projektPfad(), e.pfad)
      reiterSchliessen(e.pfad, true)
      await baumLaden()
    },
  })

async function duplizieren(e: Eintrag) {
  await allesSichern()
  const name = await rust.duplizieren(projektPfad(), e.pfad)
  await baumLaden()
  dateiOeffnen(verbinden(ordnerVon(e.pfad), name))
}
/** GIF, WebP und Ähnliches kann Texwell nur zeigen. */
const bearbeitbar = (e: Eintrag) => !e.kinder && (vorschauArt(e.name) !== 'bild' || auchText(e.name) || schneidbar(e.name))

/** `kurz`: über die drei Punkte, nur was diesen Eintrag betrifft. */
type Menue = { x: number; y: number; eintrag: Eintrag | null; kurz?: boolean }

export function Dateibaum() {
  const baum = useProjekt((s) => s.baum)
  const aktiv = useDokumente((s) => s.aktiv)
  const sucht = useSuche((s) => !!s.wort)
  useProjekt((s) => s.einstellungen.projekte)
  const auf = new Set(projekteinstellungen().ordner)
  const [ziel, setZiel] = useState<string | null>(null)
  const [menue, setMenue] = useState<Menue | null>(null)

  useEffect(() => {
    if (!menue) return
    const weg = () => setMenue(null)
    const taste = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && weg()
    addEventListener('click', weg)
    addEventListener('blur', weg)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('click', weg)
      removeEventListener('blur', weg)
      removeEventListener('keydown', taste)
    }
  }, [menue])

  const klappen = (pfad: string) => ordnerMerken((o) => (o.includes(pfad) ? o.filter((p) => p !== pfad) : [...o, pfad]))
  const ablegen = (ordner: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(ZUG)) return
      e.preventDefault()
      e.stopPropagation()
      setZiel(ordner)
    },
    onDragLeave: () => setZiel(null),
    onDrop: (e: DragEvent) => {
      const von = e.dataTransfer.getData(ZUG)
      setZiel(null)
      if (!von) return
      e.preventDefault()
      e.stopPropagation()
      verschieben(von, verbinden(ordner, von.split('/').pop()!)).catch(melden)
    },
  })
  const kontext = (eintrag: Eintrag | null) => (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setMenue({ x: Math.min(e.clientX, innerWidth - 200), y: Math.min(e.clientY, innerHeight - 270), eintrag })
  }
  const taste = (e: KeyboardEvent<HTMLButtonElement>, eintrag: Eintrag) => {
    const zeilen = [...e.currentTarget.closest('.liste')!.querySelectorAll<HTMLButtonElement>('.zeile')]
    const nr = zeilen.indexOf(e.currentTarget)
    if (e.key === 'F2') umbenennen(eintrag)
    else if (e.key === 'Delete') loeschen(eintrag)
    else if (e.key === 'ArrowDown') zeilen[nr + 1]?.focus()
    else if (e.key === 'ArrowUp') zeilen[nr - 1]?.focus()
    else if (eintrag.kinder && (e.key === 'ArrowLeft') === auf.has(eintrag.pfad) && /Arrow(Left|Right)/.test(e.key)) klappen(eintrag.pfad)
    else return
    e.preventDefault()
  }

  const zeilen = (liste: Eintrag[], tiefe: number) =>
    liste.map((e) => {
      const offen = e.kinder && auf.has(e.pfad)
      return (
        <div key={e.pfad}>
          <div className="zeilenhalter">
          <button
            className={`zeile ${e.kinder ? 'ordner' : ''} ${e.pfad === aktiv ? 'aktiv' : ''} ${ziel === e.pfad ? 'ziel' : ''}`}
            style={{ paddingLeft: (e.kinder ? 4 : 23) + tiefe * 14 }}
            aria-expanded={e.kinder ? !!offen : undefined}
            title={e.pfad}
            draggable
            onDragStart={(ev) => { ev.dataTransfer.setData(ZUG, e.pfad); ev.dataTransfer.effectAllowed = 'move' }}
            onClick={() => (e.kinder ? klappen(e.pfad) : dateiOeffnen(e.pfad))}
            onContextMenu={kontext(e)}
            onKeyDown={(ev) => taste(ev, e)}
            {...ablegen(e.kinder ? e.pfad : ordnerVon(e.pfad))}
          >
            {e.kinder && <Symbol name="klappe" groesse={12} className={offen ? '' : 'zu-klappe'} />}
            <Symbol name={e.kinder ? 'ordner' : /\.(png|jpe?g|pdf|svg|eps|gif|webp)$/i.test(e.name) ? 'bild' : 'datei'} />
            <span>{e.name}</span>
          </button>
          <button
            className="knopf punkte" tabIndex={-1} aria-label={`Aktionen für ${e.name}`} title="Bearbeiten, duplizieren, löschen …" aria-haspopup="menu" aria-expanded={menue?.eintrag?.pfad === e.pfad}
            onClick={(ev) => { ev.stopPropagation(); const r = ev.currentTarget.getBoundingClientRect(); setMenue(menue?.eintrag?.pfad === e.pfad ? null : { x: Math.min(r.left, innerWidth - 200), y: Math.min(r.bottom + 2, innerHeight - 190), eintrag: e, kurz: !e.kinder }) }}
          ><Symbol name="punkte" /></button>
          </div>
          {offen && zeilen(e.kinder!, tiefe + 1)}
        </div>
      )
    })

  const ordnerImMenue = menue?.eintrag ? (menue.eintrag.kinder ? menue.eintrag.pfad : ordnerVon(menue.eintrag.pfad)) : ''
  return (
    <nav className="baum" aria-label="Dateien">
      <div className="leiste">
        <Suchfeld />
        <button className="knopf" title="Neue Datei" aria-label="Neue Datei" onClick={() => neu('datei', ordnerVon(aktiv))}><Symbol name="neu" /></button>
        <button className="knopf" title="Neuer Ordner" aria-label="Neuer Ordner" onClick={() => neu('ordner', '')}><Symbol name="neuerOrdner" /></button>
      </div>
      {sucht ? <Suchtreffer /> : <div className={`liste ${ziel === '' ? 'ziel' : ''}`} onContextMenu={kontext(null)} {...ablegen('')}>
        {baum.length ? zeilen(baum, 0) : <div className="leer"><p>Der Ordner ist leer. Lege mit dem Plus die erste Datei an.</p></div>}
      </div>}
      {/* Direkt im Fenster: Im Reiter würde das Menü abgeschnitten und versetzt. */}
      {menue && createPortal(
        <div className="menue" role="menu" style={{ left: menue.x, top: menue.y }}>
          {menue.eintrag && bearbeitbar(menue.eintrag) && <button role="menuitem" onClick={() => void bearbeiten(menue.eintrag!.pfad).catch(melden)}>Bearbeiten</button>}
          {menue.eintrag && !menue.eintrag.kinder && <button role="menuitem" onClick={() => void duplizieren(menue.eintrag!).catch(melden)}>Duplizieren</button>}
          {!menue.kurz && <button role="menuitem" onClick={() => neu('datei', ordnerImMenue)}>Neue Datei</button>}
          {!menue.kurz && <button role="menuitem" onClick={() => neueZeichnung(ordnerImMenue)}>Neue Zeichnung</button>}
          {!menue.kurz && <button role="menuitem" onClick={() => neu('ordner', ordnerImMenue)}>Neuer Ordner</button>}
          {menue.eintrag && /\.(tex|ltx)$/i.test(menue.eintrag.name) && <button role="menuitem" onClick={() => void projektEinstellen({ haupt: menue.eintrag!.pfad }).catch(melden)}>Als Hauptdatei</button>}
          {menue.eintrag && <button role="menuitem" onClick={() => umbenennen(menue.eintrag!)}>Umbenennen <small>F2</small></button>}
          {menue.eintrag && <button role="menuitem" onClick={() => loeschen(menue.eintrag!)}>Löschen <small>Entf</small></button>}
        </div>,
        document.body,
      )}
    </nav>
  )
}
