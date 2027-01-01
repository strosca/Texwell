// Vorlagen aus fertigen Dateien: aus dem offenen Projekt, einem Ordner oder einer ZIP-Datei. Dazu ganze Projekte als ZIP.
import { open, save } from '@tauri-apps/plugin-dialog'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { ordnername } from '../../gemeinsam/ordnername'
import { rust } from '../../gemeinsam/rust'
import { allesSichern } from '../editor/dokumente'
import { projektOeffnen, useProjekt } from '../projekt/projekt'

/** Der jetzige Stand mit allem, was darin steht. Ohne Text und Namen geht es über das Ableiten. */
export function alsVorlageSpeichern() {
  const { projekt } = useProjekt.getState()
  if (!projekt) return
  fragen({
    titel: 'Als Vorlage speichern',
    text: 'Texwell sichert den jetzigen Stand des Projekts mit Text, Bildern und Namen. Neue Projekte daraus beginnen genau so. Was du hier später änderst, ändert die Vorlage nicht.',
    eingabe: projekt.name,
    ja: 'Speichern',
    tun: async (name) => {
      await allesSichern()
      await rust.vorlageSpeichern(projekt.pfad, name)
      melden(`Vorlage „${name}“ gespeichert.`)
    },
  })
}

/** Zum Beispiel ein Export aus Overleaf. Das Projekt entsteht im Arbeitsordner und öffnet sich. */
export async function zipOeffnen() {
  const quelle = await open({ title: 'ZIP-Datei als Projekt öffnen', filters: [{ name: 'ZIP-Datei', extensions: ['zip'] }] })
  if (!quelle) return
  const ordner = await rust.arbeitsordner()
  fragen({
    titel: 'Projekt aus ZIP-Datei',
    text: `Texwell entpackt die Datei in einen neuen Ordner unter ${ordner}. Wie soll das Projekt heißen?`,
    eingabe: ordnername(quelle).replace(/\.zip$/i, ''),
    ja: 'Öffnen',
    tun: async (name) => projektOeffnen(await rust.projektImportieren(ordner, name, quelle)),
  })
}

export function alsZipExportieren() {
  const { projekt } = useProjekt.getState()
  if (!projekt) return
  void (async () => {
    const ziel = await save({ title: 'Projekt als ZIP exportieren', defaultPath: `${projekt.name}.zip`, filters: [{ name: 'ZIP-Datei', extensions: ['zip'] }] })
    if (!ziel) return
    await allesSichern()
    await rust.projektExportieren(projekt.pfad, ziel)
    melden(`Gespeichert: ${ziel}`)
  })().catch(melden)
}

export async function importieren(art: 'ordner' | 'zip', fertig: (name: string) => void) {
  const quelle = await open(art === 'ordner' ? { directory: true, title: 'Ordner als Vorlage wählen' } : { title: 'ZIP-Datei als Vorlage wählen', filters: [{ name: 'ZIP-Datei', extensions: ['zip'] }] })
  if (!quelle) return
  fragen({
    titel: 'Fertige Vorlage übernehmen',
    text: 'Texwell kopiert alle Dateien, wie sie sind, auch den Text. Unter welchem Namen soll sie erscheinen?',
    eingabe: art === 'zip' ? ordnername(quelle).replace(/\.zip$/i, '') : ordnername(quelle),
    ja: 'Übernehmen',
    tun: async (name) => {
      await rust.vorlageImportieren(quelle, name)
      fertig(name)
    },
  })
}

export const vorlageLoeschen = (name: string, fertig: () => void) =>
  fragen({ titel: `Vorlage „${name}“ löschen?`, text: 'Sie kommt in den Papierkorb. Projekte daraus bleiben.', ja: 'In den Papierkorb', tun: () => rust.vorlageLoeschen(name).then(fertig) })
