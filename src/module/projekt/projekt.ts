import { open } from '@tauri-apps/plugin-dialog'
import { create } from 'zustand'
import { melden, useMeldung } from '../../gemeinsam/meldung'
import { rust, type Einstellungen, type Eintrag, type Projekt, type Projekteinstellungen } from '../../gemeinsam/rust'
import { themaAnwenden } from '../../theme/themen'
import { allesSichern, dokumente, useDokumente } from '../editor/dokumente'

type Zustand = { bereit: boolean; projekt: Projekt | null; baum: Eintrag[]; einstellungen: Einstellungen }

export const useProjekt = create<Zustand>(() => ({
  bereit: false,
  projekt: null,
  baum: [],
  einstellungen: { zuletzt: [], thema: null, layouts: {}, projekte: {} },
}))
const { getState: jetzt, setState: setzen } = useProjekt

const VORGABE: Projekteinstellungen = { haupt: null, engine: null, auto: true, shellEscape: false, merken: true, claudeZugriff: false, sprache: null, ordner: [] }
export const projekteinstellungen = (): Projekteinstellungen => ({ ...VORGABE, ...jetzt().einstellungen.projekte[jetzt().projekt?.pfad ?? ''] })

export async function projekteinstellungenMerken(werte: Partial<Projekteinstellungen>) {
  const projekt = jetzt().projekt?.pfad
  if (!projekt) return
  const neu = { ...projekteinstellungen(), ...werte }
  setzen((s) => ({ einstellungen: { ...s.einstellungen, projekte: { ...s.einstellungen.projekte, [projekt]: neu } } }))
  await rust.projektEinstellen(projekt, neu)
}

export function themaWaehlen(thema: string | null) {
  themaAnwenden(thema)
  setzen((s) => ({ einstellungen: { ...s.einstellungen, thema } }))
  void rust.themaMerken(thema).catch(melden)
}

/** Lädt die Einstellungen. Danach erscheint die Startseite. */
export async function starten() {
  try {
    const einstellungen = await rust.einstellungen()
    themaAnwenden(einstellungen.thema)
    setzen({ einstellungen })
  } catch (e) {
    melden(e)
  }
  setzen({ bereit: true })
}

export async function projektWaehlen() {
  const pfad = await open({ directory: true, title: 'Projektordner öffnen' })
  if (pfad) await projektOeffnen(pfad).catch(melden)
}

export async function projektOeffnen(pfad: string) {
  if (jetzt().projekt?.pfad === pfad) return
  await projektSchliessen()
  const projekt = await rust.projektOeffnen(pfad)
  const [baum, einstellungen] = await Promise.all([rust.baum(pfad), rust.projektMerken(pfad)])
  useMeldung.setState({ text: projekt.beobachtet ? '' : 'Windows meldet für diesen Ordner keine Änderungen. Texwell prüft sie, sobald du ins Fenster zurückkommst.' })
  setzen({ projekt, baum, einstellungen })
}

export async function projektSchliessen() {
  await allesSichern()
  const alt = jetzt().projekt?.pfad
  // Höchstens kurz: Ein großes Projekt soll das Schließen nicht aufhalten.
  if (alt) await Promise.race([rust.historieSichern(alt, false, null, null), new Promise((ok) => setTimeout(ok, 3000))]).catch(() => {})
  await Promise.all(dokumente().map((d) => d.schliessen(false)))
  await rust.projektSchliessen()
  useDokumente.setState({ aktiv: '', gespeichertUm: null })
  setzen({ projekt: null, baum: [] })
}

export async function projektVergessen(pfad: string) {
  setzen({ einstellungen: await rust.projektVergessen(pfad) })
}

export async function baumLaden() {
  const pfad = jetzt().projekt?.pfad
  if (!pfad) return
  const baum = await rust.baum(pfad)
  if (jetzt().projekt?.pfad === pfad) setzen({ baum })
}
