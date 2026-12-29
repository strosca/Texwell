// Zeichnungen anlegen, PDF-Seiten zum Bearbeiten umwandeln und als PDF speichern.
import { create } from 'zustand'
import { dateiOeffnen } from '../../app/anordnung'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import type { Ablage } from '../editor/dokumente'
import { pdfBibliothek } from '../pdf/ansicht'
import { baumLaden, useProjekt } from '../projekt/projekt'
import { druckfassung, einlesen, leereZeichnung } from './svg'

export type Ansichtsart = 'vorschau' | 'zeichnen' | 'text'
/** Wie jede Datei mit mehreren Ansichten gerade zu sehen ist. */
export const useAnsicht = create<Record<string, Ansichtsart>>(() => ({}))
export const zeigenAls = (pfad: string, art: Ansichtsart) => useAnsicht.setState({ [pfad]: art })

const projektPfad = () => useProjekt.getState().projekt!.pfad
const ohneEndung = (pfad: string) => pfad.replace(/\.[^./]+$/, '')

export function zumZeichnen(pfad: string) {
  zeigenAls(pfad, 'zeichnen')
  dateiOeffnen(pfad)
}

async function anlegen(pfad: string, text: string) {
  const projekt = projektPfad()
  await rust.dateiAnlegen(projekt, pfad) // scheitert, wenn es sie schon gibt
  await rust.schreiben(projekt, pfad, text, { crlf: false, bom: false }, await rust.stand(projekt, pfad))
  await baumLaden()
  zumZeichnen(pfad)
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

/** Ein einseitiges PDF als Zeichnung: gelesen als SVG, gespeichert wieder als PDF. */
export const pdfAblage: Ablage = {
  async lesen(projekt, pfad) {
    const stand = await rust.stand(projekt, pfad)
    // Beim Speichern gingen die anderen Seiten verloren.
    if (stand === null || (await seitenzahl(projekt, pfad)) !== 1) throw 'Nur PDFs mit einer Seite lassen sich direkt bearbeiten.'
    return { text: await rust.pdfZerlegen(projekt, pfad, 1), stand, format: { crlf: false, bom: false } }
  },
  schreiben(projekt, pfad, text, _format, erwartet) {
    const { svg, breite, hoehe } = druckfassung(einlesen(text).svg)
    return rust.zeichnungAlsPdf(projekt, pfad, svg, breite, hoehe, erwartet)
  },
}

/** „Bearbeiten“ im Dateibaum. */
export async function bearbeiten(pfad: string) {
  if (/\.svg$/i.test(pfad)) return zumZeichnen(pfad)
  if (!/\.pdf$/i.test(pfad)) { zeigenAls(pfad, 'text'); return dateiOeffnen(pfad) }
  if ((await seitenzahl(projektPfad(), pfad)) === 1) return zumZeichnen(pfad)
  zeigenAls(pfad, 'vorschau')
  dateiOeffnen(pfad)
  melden('Dieses PDF hat mehrere Seiten. Blättere zur gewünschten und klicke darüber auf „Seite … bearbeiten“.')
}

/** Offene Ansichten ziehen mit um. */
export const ansichtUmbenannt = (von: string, nach: string) =>
  useAnsicht.setState((s) => Object.fromEntries(Object.entries(s).filter(([p]) => p === von || p.startsWith(`${von}/`)).map(([p, a]) => [nach + p.slice(von.length), a])))

/** Eine Seite von mehreren: Sie wird zu einem SVG daneben, das PDF bleibt, wie es ist. */
export async function pdfBearbeiten(pfad: string, seite: number, seiten: number) {
  if (seiten === 1) return zumZeichnen(pfad)
  const ziel = `${ohneEndung(pfad)}-seite${seite}.svg`
  if ((await rust.stand(projektPfad(), ziel)) !== null)
    return fragen({ titel: 'Die Zeichnung gibt es schon', text: `Texwell öffnet „${ziel}“. Soll das PDF neu umgewandelt werden, lösche oder verschiebe diese Datei vorher.`, ja: 'Öffnen', tun: async () => zumZeichnen(ziel) })
  await anlegen(ziel, await rust.pdfZerlegen(projektPfad(), pfad, seite))
}

/** PDFs, deren Ersetzen der Nutzer in dieser Sitzung erlaubt hat. */
const erlaubt = new Set<string>()

export async function alsPdf(pfad: string, druck: () => { svg: string; breite: number; hoehe: number }) {
  const projekt = projektPfad(), ziel = `${ohneEndung(pfad)}.pdf`, schluessel = `${projekt}|${ziel}`
  const speichern = async () => {
    const { svg, breite, hoehe } = druck()
    await rust.zeichnungAlsPdf(projekt, ziel, svg, breite, hoehe, null)
    erlaubt.add(schluessel)
    await baumLaden()
    melden(`Gespeichert. Ins Dokument kommt es mit \\includegraphics{${ziel}}`)
  }
  if (erlaubt.has(schluessel) || (await rust.stand(projekt, ziel)) === null) return speichern()
  fragen({ titel: `„${ziel}“ ersetzen?`, text: 'Dieses PDF gibt es schon. Die Zeichnung tritt an seine Stelle.', ja: 'Ersetzen', tun: async () => { erlaubt.add(schluessel); await speichern() } })
}
