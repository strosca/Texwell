import { Symbol } from '../../gemeinsam/Symbol'

export function Zoom({ prozent, zoomen, breite }: { prozent: number; zoomen: (f: number) => void; breite: () => void }) {
  return (
    <>
      <button className="knopf" title="Kleiner (Strg und Mausrad)" aria-label="Kleiner" onClick={() => zoomen(1 / 1.15)}><Symbol name="minus" groesse={13} /></button>
      <span className="zahl">{prozent} %</span>
      <button className="knopf" title="Größer (Strg und Mausrad)" aria-label="Größer" onClick={() => zoomen(1.15)}><Symbol name="neu" groesse={13} /></button>
      <button className="knopf" title="Einpassen" aria-label="Einpassen" onClick={breite}><Symbol name="breite" /></button>
    </>
  )
}
