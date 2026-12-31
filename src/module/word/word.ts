// Word-Dateien als LaTeX-Projekt öffnen. Das Umwandeln erledigt der Rust-Teil mit Pandoc, auf diesem PC.
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { ordnername } from '../../gemeinsam/ordnername'
import { rust } from '../../gemeinsam/rust'
import { projektOeffnen } from '../projekt/projekt'
import { berichttext, lagetext } from './bericht'

export async function wordOeffnen() {
  const quelle = await open({ title: 'Word-Datei als LaTeX-Projekt öffnen', filters: [{ name: 'Word-Datei', extensions: ['docx', 'docm'] }] })
  if (!quelle) return
  const [ordner, bereit] = await Promise.all([rust.arbeitsordner(), rust.wordBereit()])
  let abgebrochen = false
  const laden = 'Dafür lädt Texwell einmal das freie Programm Pandoc von GitHub, 46 MB. Dein Text bleibt auf diesem PC. '
  fragen({
    titel: 'Projekt aus Word-Datei',
    text: `Texwell macht daraus ein LaTeX-Projekt in einem neuen Ordner unter ${ordner}. Die Word-Datei bleibt, wie sie ist. ${bereit ? '' : laden}Wie soll das Projekt heißen?`,
    eingabe: ordnername(quelle).replace(/\.doc[xm]$/i, ''),
    ja: bereit ? 'Öffnen' : 'Laden und öffnen',
    tun: async (name, lage) => {
      const still = await listen<[string, number | null]>('word-stand', ({ payload: [schritt, anteil] }) => lage(lagetext(schritt, anteil)))
      try {
        const { pfad, hinweise } = await rust.wordImportieren(ordner, name, quelle)
        // Kam das Abbrechen zu spät, bleibt der fertige Ordner liegen, öffnet sich aber nicht.
        if (abgebrochen) return melden(`Das Projekt war schon fertig. Es liegt in ${pfad}`)
        await projektOeffnen(pfad)
        melden(berichttext(hinweise))
      } finally {
        still()
      }
    },
    abbrechen: () => {
      abgebrochen = true
      void rust.wordAbbrechen()
    },
  })
}
