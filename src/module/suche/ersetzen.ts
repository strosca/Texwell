// Ersetzen im ganzen Projekt. Davor und danach entsteht ein Stand in der Historie, so lässt es sich zurücknehmen.
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { allesAbgleichen, allesSichern, useDokumente } from '../editor/dokumente'
import { sichern } from '../historie/historie'
import { useProjekt } from '../projekt/projekt'
import { texte, texteVeraltet } from '../projekt/texte'
import { ersetzenIn, type Suchart } from './suchen'

const stellen = (n: number, dateien: number) => `${n} ${n === 1 ? 'Stelle' : 'Stellen'} in ${dateien} ${dateien === 1 ? 'Datei' : 'Dateien'}`

async function ersetzen(wort: string, durch: string, art: Suchart) {
  const projekt = useProjekt.getState().projekt!.pfad
  await allesSichern()
  const offen = Object.entries(useDokumente.getState().offen).find(([, o]) => o.zustand !== 'sauber')
  if (offen) throw `„${offen[0]}“ ist noch nicht gespeichert. Kläre das zuerst.`
  await sichern({ zwang: true, anlass: `Vor dem Ersetzen von „${wort}“` })
  texteVeraltet()
  let n = 0, dateien = 0
  const gescheitert: string[] = []
  for (const { pfad } of await texte()) {
    try {
      const t = await rust.lesen(projekt, pfad), neu = ersetzenIn(t.text, wort, durch, art)
      if (!neu.zahl) continue
      const g = await rust.schreiben(projekt, pfad, neu.text, t.format, t.stand)
      if (g.art !== 'ok') { gescheitert.push(pfad); continue }
      n += neu.zahl
      dateien++
    } catch { gescheitert.push(pfad) }
  }
  texteVeraltet()
  await allesAbgleichen()
  await sichern({ zwang: true, anlass: `„${wort}“ durch „${durch}“ ersetzt` })
  useDokumente.setState({ gespeichertUm: new Date() })
  melden(`${stellen(n, dateien)} ersetzt. Zurücknehmen geht in der Historie.${gescheitert.length ? ` Nicht geändert: ${gescheitert.join(', ')}.` : ''}`)
}

export async function ersetzenFragen(wort: string, durch: string, art: Suchart) {
  const treffer = (await texte()).map((t) => ersetzenIn(t.text, wort, durch, art).zahl).filter(Boolean)
  if (!treffer.length) return melden('Kein Treffer im Text.')
  fragen({
    titel: `${stellen(treffer.reduce((a, b) => a + b), treffer.length)} ersetzen?`,
    text: durch ? `„${wort}“ wird zu „${durch}“.` : `„${wort}“ wird überall gelöscht.`,
    ja: 'Ersetzen',
    tun: () => ersetzen(wort, durch, art),
  })
}
