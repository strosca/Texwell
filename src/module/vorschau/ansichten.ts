// Welche Ansicht jeder Reiter zeigt und welche Seite eines PDFs dran ist.
import { create } from 'zustand'
import { dateiOeffnen, vorherFragen } from '../../app/anordnung'
import { schneidbar } from './art'

export type Ansichtsart = 'vorschau' | 'zuschneiden' | 'zeichnen' | 'text'
export const useAnsicht = create<Record<string, Ansichtsart>>(() => ({}))
export const zeigenAls = (pfad: string, art: Ansichtsart) => useAnsicht.setState({ [pfad]: art })

export type Seitenstand = { seite: number; seiten: number }
export const useSeiten = create<Record<string, Seitenstand>>(() => ({}))
const ERSTE: Seitenstand = { seite: 1, seiten: 1 }
export const useSeite = (pfad: string) => useSeiten((s) => s[pfad]) ?? ERSTE
export const seitenstand = (pfad: string) => useSeiten.getState()[pfad] ?? ERSTE
/** Merkt Seite oder Anzahl. Eine Seite, die es nicht gibt, wird zur nächsten vorhandenen. */
export function seiteMerken(pfad: string, neu: Partial<Seitenstand>) {
  const s = { ...seitenstand(pfad), ...neu }
  s.seite = Math.max(1, Math.min(s.seite, s.seiten))
  const alt = useSeiten.getState()[pfad]
  if (alt?.seite !== s.seite || alt.seiten !== s.seiten) useSeiten.setState({ [pfad]: s })
}

/** Wechselt die Ansicht oder Seite. In PDFs und Bildern gehört Ungespeichertes zur Ansicht, deshalb vorher die Frage. */
export function wechseln(pfad: string, art: Ansichtsart, seite?: number) {
  const los = () => { if (seite) seiteMerken(pfad, { seite }); zeigenAls(pfad, art) }
  if (schneidbar(pfad)) vorherFragen(pfad, los)
  else los()
}

export function oeffnenAls(pfad: string, art: Ansichtsart) {
  wechseln(pfad, art)
  dateiOeffnen(pfad)
}

/** Offene Ansichten ziehen mit um. */
export function ansichtUmbenannt(von: string, nach: string) {
  const neu = <T,>(alle: Record<string, T>) => Object.fromEntries(Object.entries(alle).filter(([p]) => p === von || p.startsWith(`${von}/`)).map(([p, a]) => [nach + p.slice(von.length), a]))
  useAnsicht.setState((s) => neu(s))
  useSeiten.setState((s) => neu(s))
}
