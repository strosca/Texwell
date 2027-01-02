// Dimmt das helle Blatt, etwa nachts. Der Wert gilt für alle Projekte und auch im eigenen Fenster des PDFs.
import { create } from 'zustand'
import { Symbol } from '../../gemeinsam/Symbol'

const PLATZ = 'texwell-blatthelligkeit', DUNKELST = 20
type Helligkeit = { wert: number; /** Womit ein Klick auf die Sonne wieder dimmt. */ zuletzt: number }

function lesen(): Helligkeit {
  const [wert, zuletzt] = (localStorage.getItem(PLATZ) ?? '').split(' ').map(Number)
  const gut = (n: number, sonst: number) => (n >= DUNKELST && n <= 100 ? n : sonst)
  return { wert: gut(wert, 100), zuletzt: gut(zuletzt, 60) }
}
const useHelligkeit = create<Helligkeit>(lesen)
const anwenden = () => document.documentElement.style.setProperty('--blatt-schleier', String(1 - useHelligkeit.getState().wert / 100))
anwenden()
useHelligkeit.subscribe(anwenden)
// Andere Fenster von Texwell teilen sich den Speicher.
addEventListener('storage', (e) => { if (e.key === PLATZ) useHelligkeit.setState(lesen()) })

function setzen(wert: number) {
  const neu = { wert, zuletzt: wert < 100 ? wert : useHelligkeit.getState().zuletzt }
  useHelligkeit.setState(neu)
  localStorage.setItem(PLATZ, `${neu.wert} ${neu.zuletzt}`)
}

/** Der Regler fährt nach links aus, damit die Sonne unter der Maus bleibt. */
export function Blatthelligkeit() {
  const { wert, zuletzt } = useHelligkeit()
  return (
    <span className="dimmer">
      <input type="range" min={DUNKELST} max={100} step={5} value={wert} aria-label="Helligkeit des PDFs" title={`${wert} %`} onChange={(e) => setzen(Number(e.target.value))} />
      <button className="knopf" aria-pressed={wert < 100 || undefined} title={wert < 100 ? `Blatt auf ${wert} % gedimmt. Klick macht es wieder hell.` : 'Blatt dimmen, etwa nachts'} aria-label="Blatt dimmen" onClick={() => setzen(wert < 100 ? 100 : zuletzt)}><Symbol name="sonne" /></button>
    </span>
  )
}
