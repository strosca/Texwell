// Ob alles gespeichert ist, für die Kopfleiste und die Statusleiste.
import { useDokumente } from '../module/editor/dokumente'

export function useSpeicherstand(): { art: 'gut' | 'laeuft' | 'hand' | 'schlecht'; text: string; hinweis: string } {
  const offen = useDokumente((s) => s.offen), um = useDokumente((s) => s.gespeichertUm)
  const alle = Object.values(offen)
  if (alle.some((o) => o.zustand !== 'sauber' && o.zustand !== 'offen')) return { art: 'schlecht', text: 'Nicht gespeichert', hinweis: 'Mindestens eine Datei ließ sich nicht speichern. Was zu tun ist, steht unten in ihrem Reiter.' }
  if (alle.some((o) => o.manuell && o.zustand === 'offen')) return { art: 'hand', text: 'Nicht gespeichert', hinweis: 'Beim Zeichnen und Zuschneiden speicherst du selbst, mit Strg+S oder „Speichern“' }
  if (alle.some((o) => o.zustand === 'offen')) return { art: 'laeuft', text: 'Speichert …', hinweis: 'Texwell speichert von selbst, kurz nach dem Tippen' }
  const uhr = um?.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return { art: 'gut', text: 'Gespeichert', hinweis: `Alles ist gespeichert${uhr ? `, zuletzt um ${uhr}` : ''}` }
}
