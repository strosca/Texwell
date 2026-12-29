// SVG und PDF an einen frei gewählten Ort exportieren, als PDF oder SVG.
import { save } from '@tauri-apps/plugin-dialog'
import type { Eintrag } from '../../gemeinsam/Klappmenue'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Rahmen } from '../../gemeinsam/rust'
import { dokument } from '../editor/dokumente'
import { baumLaden } from '../projekt/projekt'
import { einbetten } from '../zeichnen/bilder'
import { druckfassung, einlesen } from '../zeichnen/svg'
import { seitenstand } from './ansichten'
import { projektPfad } from './Speichern'

type Art = 'pdf' | 'svg'
const FORMAT = { crlf: false, bom: false }

/** Fragt nach dem Ort. Im Projekt steht dahinter gleich, wie die Datei ins Dokument kommt. */
async function exportieren(pfad: string, art: Art, tun: (ziel: string) => Promise<unknown>) {
  const projekt = projektPfad(), { seite, seiten } = seitenstand(pfad)
  const stamm = pfad.replace(/\.[^./]*$/, '') + (seiten > 1 ? `-seite${seite}` : '')
  const gleich = `${stamm}.${art}`.toLowerCase() === pfad.toLowerCase()
  const ziel = await save({ title: `Als ${art.toUpperCase()} exportieren`, defaultPath: `${projekt}\\${stamm.replaceAll('/', '\\')}${gleich ? '-export' : ''}.${art}`, filters: [{ name: art.toUpperCase(), extensions: [art] }] })
  if (!ziel) return
  await tun(ziel)
  await baumLaden()
  const innen = ziel.toLowerCase().startsWith(`${projekt}\\`.toLowerCase()) && ziel.slice(projekt.length + 1).replaceAll('\\', '/')
  melden(innen && art === 'pdf' ? `Gespeichert. Ins Dokument kommt es mit \\includegraphics{${innen}}` : `Gespeichert: ${ziel}`)
}

async function zeichnung(pfad: string, text: string, ziel: string, art: Art) {
  const projekt = projektPfad(), gelesen = einlesen(text)
  // Verweise auf Bilder daneben gälten am neuen Ort nicht mehr.
  const eingebettet = await einbetten(gelesen.svg, projekt, pfad)
  if (art === 'svg') return rust.schreiben(projekt, ziel, eingebettet ? new XMLSerializer().serializeToString(gelesen.svg) : text, FORMAT, null)
  const { svg, breite, hoehe } = druckfassung(gelesen.svg)
  return rust.zeichnungAlsPdf(projekt, ziel, svg, breite, hoehe, null)
}

async function pdfSeite(pfad: string, ziel: string, art: Art, rahmen?: Rahmen) {
  const projekt = projektPfad(), { seite, seiten } = seitenstand(pfad)
  if (art === 'svg') return rust.schreiben(projekt, ziel, await rust.pdfZerlegen(projekt, pfad, seite, rahmen), FORMAT, null)
  const andere = Array.from({ length: seiten }, (_, i) => i + 1).filter((n) => n !== seite)
  return rust.pdfBeschneiden(projekt, pfad, ziel, andere, rahmen ? { [seite]: rahmen } : {}, null)
}

/** Einträge fürs Menü. `text` liefert die Zeichnung, wie sie gerade aussieht, `rahmen` den Ausschnitt. */
export const exporte = (pfad: string, wie: { text?: () => string; rahmen?: Rahmen } = {}): Eintrag[] =>
  (['pdf', 'svg'] as const).map((art) => ({
    name: `${seitenstand(pfad).seiten > 1 ? `Seite ${seitenstand(pfad).seite} als` : 'Als'} ${art.toUpperCase()} exportieren …`,
    tun: () => void exportieren(pfad, art, async (ziel) => {
      if (wie.text || !/\.pdf$/i.test(pfad)) return zeichnung(pfad, wie.text?.() ?? dokument(pfad)?.text ?? (await rust.lesen(projektPfad(), pfad)).text, ziel, art)
      return pdfSeite(pfad, ziel, art, wie.rahmen)
    }).catch(melden),
  }))
