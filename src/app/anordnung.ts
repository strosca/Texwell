// Freie Anordnung: Jeder Bereich und jede Datei ist ein Reiter, Slots lassen sich beliebig teilen.
import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import { create } from 'zustand'
import { fragen } from '../gemeinsam/Frage'
import { rust } from '../gemeinsam/rust'
import { dokument, dokumente, useDokumente } from '../module/editor/dokumente'
import { useProjekt } from '../module/projekt/projekt'

export const BEREICHE = { dateien: 'Dateien', gliederung: 'Gliederung', pdf: 'PDF' } as const
export type Bereich = keyof typeof BEREICHE
/** Reiter, die nur bei Bedarf da sind und sich schließen lassen. */
export const WERKZEUGE = { einstellungen: 'Einstellungen', historie: 'Historie', git: 'Git' } as const
export type Werkzeug = keyof typeof WERKZEUGE
const LEER = 'leer'
const CLAUDE = 'claude-slot'

/** Hat das PDF ein eigenes Fenster? Ist Claude ein Reiter statt einer Ebene über der App? */
export const useAbgedockt = create(() => ({ pdf: false }))
export const useClaudeSlot = create(() => ({ da: false, vorn: false }))

export const useSichtbar = create<Record<Bereich, boolean>>(() => ({ dateien: true, gliederung: true, pdf: true }))

let api: DockviewApi | null = null
let letzteDatei: string | null = null
/** Lag das PDF mit anderen Reitern zusammen, kommt es dorthin zurück. */
let pdfHeim = ''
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
  if (!a.width) a.layout(breit, innerHeight - 90, true)
  leerZeigen()
  const dazu = (id: Bereich, referencePanel: string, direction: 'left' | 'right' | 'below') =>
    a.addPanel({ id, component: id, tabComponent: 'reiter', title: BEREICHE[id], minimumWidth: 140, position: { referencePanel, direction } })
  dazu('pdf', LEER, 'right')
  dazu('dateien', LEER, 'left')
  dazu('gliederung', 'dateien', 'below')
  // Jedes Einfügen verschiebt die Nachbarn, deshalb die Breiten zum Schluss festlegen.
  const breite = (id: Bereich, width: number) => a.getPanel(id)!.group.api.setSize({ width })
  breite('dateien', Math.min(230, breit * 0.18))
  breite('pdf', breit * 0.42)
}

const sichtbarkeitLesen = () => {
  if (!api) return
  const lesen = (id: Bereich) => {
    const p = api!.getPanel(id)
    return !!p && p.group.api.isVisible && p.group.activePanel === p
  }
  useSichtbar.setState({ dateien: lesen('dateien'), gliederung: lesen('gliederung'), pdf: lesen('pdf') || useAbgedockt.getState().pdf })
  const claude = api.getPanel(CLAUDE)
  useClaudeSlot.setState({ da: !!claude, vorn: !!claude && claude.group.activePanel === claude })
}

export function anordnungBereit(a: DockviewApi) {
  api = a
  const projekt = useProjekt.getState().projekt!.pfad
  const gemerkt = useProjekt.getState().einstellungen.layouts[projekt]
  try {
    if (!gemerkt) throw 0
    a.fromJSON(gemerkt as Parameters<DockviewApi['fromJSON']>[0])
    // Früher waren Claude und die Suche eigene Reiter.
    for (const alt of ['claude', 'suche']) { const p = a.getPanel(alt); if (p) a.removePanel(p) }
    // Früher ließen sich Bereiche einklappen. Ohne Umschalter käme man an sie nicht mehr heran.
    for (const g of a.groups) if (!g.api.isVisible) g.api.setVisible(true)
    if ((Object.keys(BEREICHE) as Bereich[]).some((id) => !a.getPanel(id))) throw 0
  } catch {
    standard(a)
    const haupt = useProjekt.getState().baum.find((e) => !e.kinder && e.name.toLowerCase() === 'main.tex')
    if (haupt) dateiOeffnen(haupt.pfad)
  }
  if (!dateiReiter().length) leerZeigen()
  if (useAbgedockt.getState().pdf) pdfPlatz(true)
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
  pdfHeim = ''
  useClaudeSlot.setState({ da: false, vorn: false })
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
export function reiterSchliessen(pfad: string, verwerfen = false) {
  for (const p of dateiReiter().filter((p) => betroffen(pfadVon(p)!, pfad))) {
    if (dateiReiter().length === 1) leerZeigen(p)
    const d = dokument(pfadVon(p)!)
    void (verwerfen ? d?.verwerfen() : d?.schliessen())
    api!.removePanel(p)
  }
}

/** Fragt, wenn der Nutzer hier noch etwas selbst speichern muss, und macht danach weiter. */
export function vorherFragen(pfad: string, weiter: () => void) {
  const d = dokument(pfad)
  if (!d?.ungespeichert || !useDokumente.getState().offen[pfad]?.manuell) return weiter()
  fragen({
    titel: `Änderungen an „${pfad.split('/').pop()}“ speichern?`,
    text: 'Sonst bleibt die Datei, wie sie vorher war.',
    ja: 'Speichern',
    tun: async () => {
      await d.speichern()
      if (d.ungespeichert) throw 'Die Datei ließ sich nicht speichern.'
      weiter()
    },
    sonst: { text: 'Verwerfen', tun: async () => { await d.verwerfen(); weiter() } },
  })
}
export const reiterSchliessenFragen = (pfad: string) => vorherFragen(pfad, () => reiterSchliessen(pfad))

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

/** Das PDF zieht in ein eigenes Fenster oder kommt zurück. Sein Slot bleibt versteckt stehen, so liegt es danach wieder am alten Platz. */
export function pdfPlatz(weg: boolean) {
  useAbgedockt.setState({ pdf: weg })
  const p = api?.getPanel('pdf')
  if (!api || !p) return
  if (weg) {
    if (p.group.panels.length > 1) {
      pdfHeim = p.group.id
      p.api.moveTo({ group: p.group, position: 'right' })
    }
    p.group.api.setVisible(false)
  } else {
    p.group.api.setVisible(true)
    const heim = api.groups.find((g) => g.id === pdfHeim)
    if (heim && heim !== p.group) p.api.moveTo({ group: heim })
    pdfHeim = ''
    p.api.setActive()
  }
  sichtbarkeitLesen()
}

/** Claude als Reiter, zuerst ganz rechts. */
export function claudeSlot(breite: number) {
  if (!api || api.getPanel(CLAUDE)) return claudeVorn()
  // Dockview verteilt den Platz sonst auf alle gleich. Dateien und Gliederung sollen aber bleiben, wie sie sind.
  const vorher = breiten(), gesamt = api.width, neu = Math.max(300, Math.min(breite, gesamt * 0.27))
  vorClaude = vorher
  const p = api.addPanel({ id: CLAUDE, component: CLAUDE, tabComponent: 'reiter', title: 'Claude', minimumWidth: 300, params: { werkzeug: CLAUDE }, position: { direction: 'right' } })
  const fest = Math.max(0, ...[...vorher].map(([g, b]) => (istSchmal(g) ? b : 0)))
  const teil = (gesamt - neu - fest) / (gesamt - fest)
  breitenSetzen(new Map([...vorher].map(([g, b]) => [g, istSchmal(g) ? b : b * teil])))
  p.group.api.setSize({ width: neu })
}

type Breiten = Map<string, number>
let vorClaude: Breiten = new Map()
const gruppe = (id: string) => api?.groups.find((g) => g.id === id)
const istSchmal = (id: string) => !!gruppe(id)?.panels.every((p) => p.id === 'dateien' || p.id === 'gliederung')
/** Von links nach rechts: Beim Setzen gibt immer der rechte Nachbar nach, so stimmen am Ende alle. */
const breiten = (): Breiten => new Map(api!.groups.filter((g) => g.api.isVisible).sort((a, b) => a.element.getBoundingClientRect().left - b.element.getBoundingClientRect().left).map((g) => [g.id, g.api.width]))
const breitenSetzen = (b: Breiten) => b.forEach((width, id) => gruppe(id)?.api.setSize({ width }))
export const claudeVorn = () => api?.getPanel(CLAUDE)?.api.setActive()
export function claudeSlotWeg() {
  werkzeugSchliessen(CLAUDE)
  // Hat sich an den Slots sonst nichts geändert, stimmen auch die Breiten von vorher wieder.
  if (api && api.groups.every((g) => vorClaude.has(g.id))) breitenSetzen(vorClaude)
}

export function bereichZeigen(id: Bereich) {
  if (id === 'pdf' && useAbgedockt.getState().pdf) return void rust.pdfFensterZeigen()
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
  const neben = api.getPanel(letzteDatei ?? '') ?? dateiReiter()[0] ?? api.getPanel(LEER)
  if (neben && !neben.group.api.isVisible) neben.group.api.setVisible(true)
  api.addPanel({ id, component: id, tabComponent: 'reiter', title: WERKZEUGE[id], params: { werkzeug: id }, position: neben && { referencePanel: neben.id, direction: 'within' } })
}

export function werkzeugSchliessen(id: Werkzeug | typeof CLAUDE) {
  const p = api?.getPanel(id)
  if (p) api!.removePanel(p)
}

export function anordnungZuruecksetzen() {
  if (!api) return
  const pfade = dateiReiter().map((p) => pfadVon(p)!)
  const { aktiv } = useDokumente.getState()
  standard(api)
  pfade.forEach(dateiOeffnen)
  if (aktiv) dateiOeffnen(aktiv)
}
