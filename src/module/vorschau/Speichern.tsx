// Speichern von Hand, dazu Kopie und Export. Für Zeichnen und Zuschneiden.
import { useState } from 'react'
import { dateiOeffnen } from '../../app/anordnung'
import { fragen } from '../../gemeinsam/Frage'
import { Klappmenue, type Eintrag } from '../../gemeinsam/Klappmenue'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { useDokumente, type Dokument } from '../editor/dokumente'
import { baumLaden, useProjekt } from '../projekt/projekt'
import { zeigenAls } from './ansichten'

const zerlegt = (pfad: string) => /^(.*?)(\.[^./]*)?$/s.exec(pfad)!

/** Fragt nach dem Namen, legt die Kopie an und zeigt sie. Das Original bleibt, wie es war. */
async function kopieren(dok: Dokument, zusatz: string) {
  const { projekt, pfad } = dok, [, stamm, endung = ''] = zerlegt(pfad)
  let vorschlag = `${stamm}-${zusatz}${endung}`
  for (let nr = 2; (await rust.stand(projekt, vorschlag)) !== null; nr++) vorschlag = `${stamm}-${zusatz}${nr}${endung}`
  fragen({
    titel: 'Als Kopie speichern',
    text: 'Das Original bleibt, wie es war.',
    eingabe: vorschlag,
    ja: 'Speichern',
    tun: async (name) => {
      const ziel = name.toLowerCase().endsWith(endung.toLowerCase()) ? name : name + endung
      await rust.dateiAnlegen(projekt, ziel) // prüft den Namen und scheitert, wenn es ihn schon gibt
      try {
        await dok.kopieSpeichern(ziel)
      } catch (e) {
        await rust.papierkorb(projekt, ziel).catch(() => {})
        throw e
      }
      zeigenAls(pfad, 'vorschau')
      await dok.verwerfen()
      await baumLaden()
      dateiOeffnen(ziel)
      if (ziel.toLowerCase().endsWith('.pdf')) melden(`Kopie gespeichert. Ins Dokument kommt sie mit \\includegraphics{${ziel}}`)
    },
  })
}

type Werte = {
  dok: Dokument | null
  /** Ende des vorgeschlagenen Namens der Kopie. */
  zusatz?: string
  titel?: string
  /** Vor dem Speichern, etwa um eine Eingabe abzuschließen. */
  vorher?: () => void
  exporte?: Eintrag[]
  /** Ersetzt das einfache Speichern, wenn danach noch etwas zu tun ist. */
  speichern: () => Promise<unknown>
}

export function Speichern({ dok, zusatz = 'kopie', titel = 'In die Datei speichern (Strg+S)', vorher, exporte = [], speichern }: Werte) {
  const offen = useDokumente((s) => (dok ? s.offen[dok.pfad]?.zustand : undefined) ?? 'sauber') !== 'sauber'
  const [laeuft, setLaeuft] = useState(false)
  const los = () => { setLaeuft(true); void speichern().catch(melden).finally(() => setLaeuft(false)) }
  return (
    <span className={`speichern-gruppe ${offen ? 'offen' : ''}`}>
      <button className="knopf speichern" disabled={!dok || !offen || laeuft} title={titel} onClick={los}>{laeuft ? 'Speichert …' : 'Speichern'}</button>
      <Klappmenue
        className="knopf mehr" title="Als Kopie speichern oder exportieren" aria-label="Weitere Arten zu speichern"
        eintraege={dok ? [{ name: 'Als Kopie speichern …', tun: () => { vorher?.(); void kopieren(dok, zusatz).catch(melden) } }, ...exporte] : []}
      ><Symbol name="klappe" groesse={11} /></Klappmenue>
    </span>
  )
}

export const projektPfad = () => useProjekt.getState().projekt!.pfad
