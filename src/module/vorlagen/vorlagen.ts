// Eigene Vorlagen: aus dem offenen Projekt, aus einem Ordner oder aus einer ZIP-Datei.
import { open } from '@tauri-apps/plugin-dialog'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { ordnername } from '../../gemeinsam/ordnername'
import { rust } from '../../gemeinsam/rust'
import { allesSichern } from '../editor/dokumente'
import { useProjekt } from '../projekt/projekt'

export function alsVorlageSpeichern() {
  const { projekt } = useProjekt.getState()
  if (!projekt) return
  fragen({
    titel: 'Als Vorlage speichern',
    text: 'Texwell kopiert dieses Projekt ohne Hilfsdateien. Die Vorlage steht dann auf der Startseite. Späteres Schreiben im Projekt ändert sie nicht.',
    eingabe: projekt.name,
    ja: 'Speichern',
    tun: async (name) => {
      await allesSichern()
      await rust.vorlageSpeichern(projekt.pfad, name)
      melden(`Vorlage „${name}“ gespeichert.`)
    },
  })
}

export async function importieren(art: 'ordner' | 'zip', fertig: (name: string) => void) {
  const quelle = await open(art === 'ordner' ? { directory: true, title: 'Ordner als Vorlage wählen' } : { title: 'ZIP-Datei als Vorlage wählen', filters: [{ name: 'ZIP-Datei', extensions: ['zip'] }] })
  if (!quelle) return
  fragen({
    titel: 'Vorlage importieren',
    text: 'Unter welchem Namen soll sie erscheinen?',
    eingabe: art === 'zip' ? ordnername(quelle).replace(/\.zip$/i, '') : ordnername(quelle),
    ja: 'Importieren',
    tun: async (name) => {
      await rust.vorlageImportieren(quelle, name)
      fertig(name)
    },
  })
}

export const vorlageLoeschen = (name: string, fertig: () => void) =>
  fragen({ titel: `Vorlage „${name}“ löschen?`, text: 'Sie kommt in den Papierkorb. Projekte daraus bleiben.', ja: 'In den Papierkorb', tun: () => rust.vorlageLoeschen(name).then(fertig) })
