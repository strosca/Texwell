// Freie Anordnung: Jeder Bereich und jede Datei ist ein Reiter, Slots lassen sich beliebig teilen.
import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import { create } from 'zustand'
import { rust } from '../gemeinsam/rust'
import { dokument, dokumente, useDokumente } from '../module/editor/dokumente'
import { useProjekt } from '../module/projekt/projekt'

export const BEREICHE = { dateien: 'Dateien', gliederung: 'Gliederung', pdf: 'PDF', claude: 'Claude' } as const
export type Bereich = keyof typeof BEREICHE
/** Reiter, die nur bei Bedarf da sind und sich schließen lassen. */
export const WERKZEUGE = { suche: 'Suche', einstellungen: 'Einstellungen' } as const
export type Werkzeug = keyof typeof WERKZEUGE
const LEER = 'leer'

export const useSichtbar = create<Record<Bereich, boolean>>(() => ({ dateien: true, gliederung: true, pdf: true, claude: true }))

let api: DockviewApi | null = null
let letzteDatei: string | null = null
let uhr: ReturnType<typeof setTimeout> | undefined

const pfadVon = (p: IDockviewPanel) => (p.params as { pfad?: string } | undefined)?.pfad
const dateiReiter = () => api?.panels.filter((p) => pfadVon(p) !== undefined) ?? []
const betroffen = (pfad: string, von: string) => pfad === von || pfad.startsWith(`${von}/`)

function leerZeigen(neben?: IDockviewPanel) {
  if (!api || api.getPanel(LEER)) return
  const bezug = neben ?? api.panels[0]
  api.addPanel({ id: LEER, component: LEER, tabComponent: 'reiter', title: 'Editor', position: bezug && { referencePanel: bezug.id, direction: neben ? 'within' : 'right' } })
}

function standard(a: DockviewApi) {
  a.clear()
  // Beim ersten Aufbau kennt Dockview seine Größe noch nicht und würde alles zu schmal anlegen.
  const breit = innerWidth - 24
  if (!a.width) a.layout(breit, innerHeight - 66, true)
  leerZeigen()
  const dazu = (id: Bereich, referencePanel: string, direction: 'left' | 'right' | 'below') =>
    a.addPanel({ id, component: id, tabComponent: 'reiter', title: BEREICHE[id], minimumWidth: 140, position: { referencePanel, direction } })
  dazu('pdf', LEER, 'right')
  dazu('claude', 'pdf', 'right')
  dazu('dateien', LEER, 'left')
  dazu('gliederung', 'dateien', 'below')
  // Jedes Einfügen verschiebt die Nachbarn, deshalb die Breiten zum Schluss festlegen.
  const breite = (id: Bereich, width: number) => a.getPanel(id)!.group.api.setSize({ width })
  breite('dateien', Math.min(230, breit * 0.18))
  breite('pdf', breit * 0.25)
  breite('claude', breit * 0.27)
}

const sichtbarkeitLesen = () => {
  if (!api) return
  const lesen = (id: Bereich) => {
    const p = api!.getPanel(id)
    return !!p && p.group.api.isVisible && p.group.activePanel === p
  }
  useSichtbar.setState({ dateien: lesen('dateien'), gliederung: lesen('gliederung'), pdf: lesen('pdf'), claude: lesen('claude') })
}

export function anordnungBereit(a: DockviewApi) {
  api = a
  const projekt = useProjekt.getState().projekt!.pfad
  const gemerkt = useProjekt.getState().einstellungen.layouts[projekt]
  try {
    if (!gemerkt) throw 0
    a.fromJSON(gemerkt as Parameters<DockviewApi['fromJSON']>[0])
    if ((Object.keys(BEREICHE) as Bereich[]).some((id) => !a.getPanel(id))) throw 0
  } catch {
    standard(a)
    const haupt = useProjekt.getState().baum.find((e) => !e.kinder && e.name.toLowerCase() === 'main.tex')
    if (haupt) dateiOeffnen(haupt.pfad)
  }
  if (!dateiReiter().length) leerZeigen()
  const aktivMerken = () => {
    const p = a.activePanel
    if (p && pfadVon(p) !== undefined) letzteDatei = p.id
    const datei = a.getPanel(letzteDatei ?? '') ?? dateiReiter()[0]
    useDokumente.setState({ aktiv: datei ? pfadVon(datei)! : '' })
    sichtbarkeitLesen()
  }
  a.onDidActivePanelChange(aktivMerken)
  a.onDidLayoutChange(() => {
    aktivMerken()
    clearTimeout(uhr)
    uhr = setTimeout(() => {
      const layout = a.toJSON()
      useProjekt.setState((s) => ({ einstellungen: { ...s.einstellungen, layouts: { ...s.einstellungen.layouts, [projekt]: layout } } }))
      void rust.layoutMerken(projekt, layout)
    }, 400)
  })
  aktivMerken()
}

export function anordnungWeg() {
  api = null
  letzteDatei = null
}

export function dateiOeffnen(pfad: string) {
  if (!api) return
  const da = dateiReiter().find((p) => pfadVon(p) === pfad)
  if (da) {
    if (!da.group.api.isVisible) da.group.api.setVisible(true)
    return da.api.setActive()
  }
  const neben = api.getPanel(letzteDatei ?? '') ?? dateiReiter()[0] ?? api.getPanel(LEER)
  if (neben && !neben.group.api.isVisible) neben.group.api.setVisible(true)
  api.addPanel({
    id: `datei:${crypto.randomUUID()}`,
    component: 'datei',
    tabComponent: 'reiter',
    title: pfad.split('/').pop()!,
    params: { pfad },
    position: neben && { referencePanel: neben.id, direction: 'within' },
  })
  const leer = api.getPanel(LEER)
  if (leer) api.removePanel(leer)
}

/** Schließt eine Datei oder alle Dateien eines Ordners. Vorher wird gespeichert. */
export function reiterSchliessen(pfad: string) {
  for (const p of dateiReiter().filter((p) => betroffen(pfadVon(p)!, pfad))) {
    if (dateiReiter().length === 1) leerZeigen(p)
    void dokument(pfadVon(p)!)?.schliessen()
    api!.removePanel(p)
  }
}

export function dateienUmbenannt(von: string, nach: string) {
  const neu = (pfad: string) => nach + pfad.slice(von.length)
  for (const d of dokumente()) if (betroffen(d.pfad, von)) d.umbenannt(neu(d.pfad))
  for (const p of dateiReiter()) {
    const pfad = pfadVon(p)!
    if (!betroffen(pfad, von)) continue
    p.api.updateParameters({ pfad: neu(pfad) })
    p.api.setTitle(neu(pfad).split('/').pop()!)
  }
  const { aktiv } = useDokumente.getState()
  if (betroffen(aktiv, von)) useDokumente.setState({ aktiv: neu(aktiv) })
}

export function bereichZeigen(id: Bereich) {
  const p = api?.getPanel(id)
  if (!p) return
  if (!p.group.api.isVisible) p.group.api.setVisible(true)
  if (p.group.activePanel !== p) p.api.setActive()
  sichtbarkeitLesen()
}

export function werkzeugOeffnen(id: Werkzeug) {
  if (!api) return
  const da = api.getPanel(id)
  if (da) {
    if (!da.group.api.isVisible) da.group.api.setVisible(true)
    return da.api.setActive()
  }
  // Die Suche gehört zu den Dateien, die Einstellungen brauchen den Platz des Editors.
  const neben = id === 'suche' ? api.getPanel('dateien') : (api.getPanel(letzteDatei ?? '') ?? dateiReiter()[0] ?? api.getPanel(LEER))
  if (neben && !neben.group.api.isVisible) neben.group.api.setVisible(true)
  api.addPanel({ id, component: id, tabComponent: 'reiter', title: WERKZEUGE[id], params: { werkzeug: id }, position: neben && { referencePanel: neben.id, direction: 'within' } })
}

export function werkzeugSchliessen(id: Werkzeug) {
  const p = api?.getPanel(id)
  if (p) api!.removePanel(p)
}

/** Klappt den Slot des Bereichs ein oder aus. Verdeckte Reiter kommen zuerst nach vorn. */
export function bereichUmschalten(id: Bereich) {
  const p = api?.getPanel(id)
  if (!p) return
  if (!p.group.api.isVisible) {
    p.group.api.setVisible(true)
    p.api.setActive()
  } else if (p.group.activePanel !== p) p.api.setActive()
  else p.group.api.setVisible(false)
  sichtbarkeitLesen()
}

export function anordnungZuruecksetzen() {
  if (!api) return
  const pfade = dateiReiter().map((p) => pfadVon(p)!)
  const { aktiv } = useDokumente.getState()
  standard(api)
  pfade.forEach(dateiOeffnen)
  if (aktiv) dateiOeffnen(aktiv)
}
