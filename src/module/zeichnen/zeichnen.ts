// Zeichnungen anlegen, PDF-Seiten zum Bearbeiten umwandeln und zurückspeichern.
import { fragen } from '../../gemeinsam/Frage'
import { rust } from '../../gemeinsam/rust'
import { dokument, type Ablage } from '../editor/dokumente'
import { pdfBibliothek } from '../pdf/ansicht'
import { baumLaden, useProjekt } from '../projekt/projekt'
import { oeffnenAls, seiteMerken, seitenstand } from '../vorschau/ansichten'
import { schneidbar } from '../vorschau/art'
import { druckfassung, einlesen, leereZeichnung } from './svg'

const projektPfad = () => useProjekt.getState().projekt!.pfad

async function anlegen(pfad: string, text: string) {
  const projekt = projektPfad()
  await rust.dateiAnlegen(projekt, pfad) // scheitert, wenn es sie schon gibt
  await rust.schreiben(projekt, pfad, text, { crlf: false, bom: false }, await rust.stand(projekt, pfad))
  await baumLaden()
  oeffnenAls(pfad, 'zeichnen')
}

/** `ordner` leer: der Bilderordner, wenn es einen gibt. */
export function neueZeichnung(ordner = '') {
  const bilder = useProjekt.getState().baum.find((e) => e.kinder && /^(bilder|abbildungen|figures|images|img)$/i.test(e.name))
  const wo = ordner || bilder?.pfad
  fragen({
    titel: 'Neue Zeichnung',
    text: 'Die Größe der Seite passt du später mit einem Klick an den Inhalt an.',
    eingabe: `${wo ? `${wo}/` : ''}zeichnung.svg`,
    ja: 'Anlegen',
    tun: (name) => zeichnungAnlegen(/\.svg$/i.test(name) ? name : `${name}.svg`),
  })
}
export const zeichnungAnlegen = (pfad: string) => anlegen(pfad, leereZeichnung())

async function seitenzahl(projekt: string, pfad: string) {
  const [{ pdfjs, beilagen }, data] = await Promise.all([pdfBibliothek(), rust.dateiRoh(projekt, pfad)])
  const aufgabe = pdfjs.getDocument({ data, ...beilagen })
  try { return (await aufgabe.promise).numPages } finally { void aufgabe.destroy() }
}

/** Eine Seite eines PDFs als Zeichnung: gelesen als SVG, gespeichert wieder als PDF. Die anderen Seiten bleiben. */
export const pdfAblage = (seite: number): Ablage => ({
  kennung: `#${seite}`,
  async lesen(projekt, pfad) {
    const stand = await rust.stand(projekt, pfad)
    if (stand === null) throw 'Die Datei gibt es nicht mehr.'
    const seiten = await seitenzahl(projekt, pfad)
    if (seite > seiten) throw `Seite ${seite} gibt es nicht mehr.`
    seiteMerken(pfad, { seiten })
    return { text: await rust.pdfZerlegen(projekt, pfad, seite), stand, format: { crlf: false, bom: false } }
  },
  schreiben(projekt, pfad, text, _format, erwartet, quelle) {
    const { svg, breite, hoehe } = druckfassung(einlesen(text).svg)
    return rust.zeichnungAlsPdf(projekt, pfad, svg, breite, hoehe, erwartet, seitenstand(quelle).seiten > 1 ? { quelle, seite } : undefined)
  },
})

/** „Bearbeiten“ im Dateibaum. */
export async function bearbeiten(pfad: string) {
  if (/\.svg$/i.test(pfad)) return oeffnenAls(pfad, 'zeichnen')
  if (!schneidbar(pfad)) return oeffnenAls(pfad, 'text')
  if (!/\.pdf$/i.test(pfad)) return oeffnenAls(pfad, 'zuschneiden')
  // Bei mehreren Seiten geht es meist darum, welche bleiben.
  const seiten = await seitenzahl(projektPfad(), pfad)
  if (!dokument(pfad)) seiteMerken(pfad, { seiten })
  oeffnenAls(pfad, seiten > 1 ? 'zuschneiden' : 'zeichnen')
}
