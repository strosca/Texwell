import { useEffect, useState } from 'react'
import { dateiOeffnen } from '../../app/anordnung'
import { Symbol } from '../../gemeinsam/Symbol'
import { useProjekt } from '../projekt/projekt'
import { neueZeichnung, zeichnungen, zumZeichnen } from './zeichnen'
import type { Eintrag } from '../../gemeinsam/rust'

const pdfs = (liste: Eintrag[]): string[] => liste.flatMap((e) => (e.kinder ? pdfs(e.kinder) : /\.pdf$/i.test(e.name) ? [e.pfad] : []))

export function ZeichnenKnopf() {
  const [offen, setOffen] = useState(false)
  const baum = useProjekt((s) => s.baum)
  useEffect(() => {
    if (!offen) return
    const weg = () => setOffen(false)
    const klick = (e: MouseEvent) => !(e.target as Element).closest('.zeichnen-knopf') && weg()
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && weg()
    addEventListener('click', klick)
    addEventListener('keydown', taste)
    return () => { removeEventListener('click', klick); removeEventListener('keydown', taste) }
  }, [offen])
  const zeile = (pfad: string, tun: () => void) => <button key={pfad} role="menuitem" title={pfad} onClick={tun}>{pfad.split('/').pop()} <small>{pfad.split('/').slice(0, -1).join('/')}</small></button>
  return (
    <span className="mit-menue">
      <button className="knopf zeichnen-knopf" aria-haspopup="menu" aria-expanded={offen} title="Vektorgrafiken zeichnen und bearbeiten" onClick={() => setOffen(!offen)}><Symbol name="stift" /><span>Zeichnen</span></button>
      {offen && (
        <div className="menue" role="menu">
          <button role="menuitem" onClick={neueZeichnung}>Neue Zeichnung …</button>
          {zeichnungen(baum).map((p) => zeile(p, () => zumZeichnen(p)))}
          {pdfs(baum).map((p) => zeile(p, () => dateiOeffnen(p)))}
        </div>
      )}
    </span>
  )
}
