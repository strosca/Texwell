// Zeichnungen anlegen, PDF-Seiten zum Bearbeiten umwandeln und als PDF speichern.
import { create } from 'zustand'
import { dateiOeffnen } from '../../app/anordnung'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Eintrag } from '../../gemeinsam/rust'
import { baumLaden, useProjekt } from '../projekt/projekt'
import { leereZeichnung } from './svg'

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

/** Alle Bilder, die sich bearbeiten lassen. */
export const zeichnungen = (liste: Eintrag[]): string[] => liste.flatMap((e) => (e.kinder ? zeichnungen(e.kinder) : /\.svg$/i.test(e.name) ? [e.pfad] : []))

export function neueZeichnung() {
  const ordner = useProjekt.getState().baum.find((e) => e.kinder && /^(bilder|abbildungen|figures|images|img)$/i.test(e.name))
  fragen({
    titel: 'Neue Zeichnung',
    text: 'Die Größe der Seite passt du später mit einem Klick an den Inhalt an.',
    eingabe: `${ordner ? `${ordner.pfad}/` : ''}zeichnung.svg`,
    ja: 'Anlegen',
    tun: (name) => anlegen(/\.svg$/i.test(name) ? name : `${name}.svg`, leereZeichnung()),
  })
}

/** Zerlegt eine PDF-Seite in Formen und legt sie als SVG daneben. Das PDF bleibt, wie es ist. */
export async function pdfBearbeiten(pfad: string, seite: number, seiten: number) {
  const ziel = `${ohneEndung(pfad)}${seiten > 1 ? `-seite${seite}` : ''}.svg`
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
    await rust.zeichnungAlsPdf(projekt, ziel, svg, breite, hoehe, erlaubt.has(schluessel))
    erlaubt.add(schluessel)
    await baumLaden()
    melden(`Gespeichert. Ins Dokument kommt es mit \\includegraphics{${ziel}}`)
  }
  if (erlaubt.has(schluessel) || (await rust.stand(projekt, ziel)) === null) return speichern()
  fragen({ titel: `„${ziel}“ ersetzen?`, text: 'Dieses PDF gibt es schon. Die Zeichnung tritt an seine Stelle.', ja: 'Ersetzen', tun: async () => { erlaubt.add(schluessel); await speichern() } })
}
