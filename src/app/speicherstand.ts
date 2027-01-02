// Ob alles gespeichert ist, für die Kopfleiste und die Statusleiste.
import { AUTOSAVE, useDokumente } from '../module/editor/dokumente'
import { useProjekt } from '../module/projekt/projekt'

export const dauer = (s: number) => (s < 60 ? `${s} ${s === 1 ? 'Sekunde' : 'Sekunden'}` : `${s / 60} ${s === 60 ? 'Minute' : 'Minuten'}`)

export function useSpeicherstand(): { art: 'gut' | 'offen' | 'hand' | 'schlecht'; text: string; hinweis: string } {
  const offen = useDokumente((s) => s.offen), um = useDokumente((s) => s.gespeichertUm)
  const auto = useProjekt((s) => s.einstellungen.autosave) ?? AUTOSAVE
  const alle = Object.values(offen)
  if (alle.some((o) => o.zustand !== 'sauber' && o.zustand !== 'offen')) return { art: 'schlecht', text: 'Nicht gespeichert', hinweis: 'Mindestens eine Datei ließ sich nicht speichern. Was zu tun ist, steht unten in ihrem Reiter.' }
  if (alle.some((o) => o.manuell && o.zustand === 'offen')) return { art: 'hand', text: 'Nicht gespeichert', hinweis: 'Beim Zeichnen und Zuschneiden speicherst du selbst, mit Strg+S oder „Speichern“' }
  if (alle.some((o) => o.zustand === 'offen')) return { art: 'offen', text: 'Nicht gespeichert', hinweis: `Texwell speichert von selbst, ${auto.art === 'takt' ? `alle ${dauer(auto.sekunden)}` : `${dauer(auto.sekunden)} nach dem letzten Tippen`}. Strg+S speichert sofort.` }
  const uhr = um?.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return { art: 'gut', text: 'Gespeichert', hinweis: `Alles ist gespeichert${uhr ? `, zuletzt um ${uhr}` : ''}` }
}
