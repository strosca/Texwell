import { rust } from '../../gemeinsam/rust'
import { dokument } from '../editor/dokumente'

const BILDER: Record<string, string> = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', bmp: 'bmp', ico: 'x-icon', avif: 'avif', svg: 'svg+xml' }
const endung = (pfad: string) => /\.([^./]+)$/.exec(pfad)?.[1].toLowerCase() ?? ''

/** Wie eine Datei angezeigt wird. `null`: als Text im Editor. */
export function vorschauArt(pfad: string): 'bild' | 'pdf' | 'tabelle' | null {
  const e = endung(pfad)
  return e in BILDER ? 'bild' : e === 'pdf' ? 'pdf' : e === 'csv' || e === 'tsv' ? 'tabelle' : null
}
/** Dateien mit Vorschau, die sich auch als Text bearbeiten lassen. */
export const auchText = (pfad: string) => ['svg', 'csv', 'tsv'].includes(endung(pfad))

/** Dateien, bei denen sich ein Ausschnitt speichern lässt. */
export const schneidbar = (pfad: string) => ['pdf', 'png', 'jpg', 'jpeg'].includes(endung(pfad))

/** Inhalt von der Platte. Was im Editor offen ist, zählt mit seinen letzten Eingaben. */
export async function inhalt(projekt: string, pfad: string): Promise<Uint8Array<ArrayBuffer>> {
  const offen = auchText(pfad) ? dokument(pfad) : undefined
  return offen ? new TextEncoder().encode(offen.text) : rust.dateiRoh(projekt, pfad)
}

/** Adresse für <img>. So eingebunden führt auch ein SVG keine Skripte aus. Danach freigeben! */
export const bildAdresse = async (projekt: string, pfad: string) =>
  URL.createObjectURL(new Blob([await inhalt(projekt, pfad)], { type: `image/${BILDER[endung(pfad)]}` }))
