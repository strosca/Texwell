// Alle Angaben eines Layouts zum Ausfüllen. Was leer bleibt, bestimmt LaTeX.
import { useId, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import { alsZahl, GRUPPEN, type Angaben, type Feld, type Wert } from './angaben'
import { mitKapiteln } from './erzeugen'

/** Felder, die nur manchmal etwas bewirken. */
const NUR: Record<string, (a: Angaben) => boolean> = {
  ...Object.fromEntries(['groesseKapitel', 'vorKapitel', 'nachKapitel', 'fussnotenDurch'].map((id) => [id, mitKapiteln])),
  ...Object.fromEntries(['arbeitsart', 'hochschule', 'fachbereich', 'matrikel', 'betreuer'].map((id) => [id, (a: Angaben) => a.titelArt === 'seite'])),
  inhaltTiefe: (a) => !!a.inhalt, roemisch: (a) => !!(a.inhalt || a.abbildungen || a.tabellen),
}
const OFFEN = ['Dokument', 'Seitenränder', 'Text', 'Überschriften']
const alsText = (w: Wert | undefined) => (w === undefined ? '' : String(w).replace('.', ','))

type Eingabe<A extends Feld['art']> = { feld: Extract<Feld, { art: A }>; id: string; wert: Wert | undefined; setzen: (w: Wert | undefined) => void }

function Zahl({ feld, id, wert, setzen }: Eingabe<'zahl'>) {
  const [roh, setRoh] = useState(alsText(wert))
  const [bekannt, setBekannt] = useState(wert)
  // Von außen geändert, zum Beispiel durch Claude. Halb Getipptes bleibt dagegen stehen.
  if (wert !== bekannt) {
    setBekannt(wert)
    setRoh(alsText(wert))
  }
  const n = alsZahl(roh), gut = !roh.trim() || (n !== null && n >= feld.min && n <= feld.max)
  return (
    <span className="mit-einheit">
      <input id={id} inputMode="decimal" value={roh} placeholder={feld.beispiel} aria-invalid={!gut} title={gut ? undefined : `${alsText(feld.min)} bis ${alsText(feld.max)}`}
        onChange={(e) => {
          setRoh(e.target.value)
          const neu = alsZahl(e.target.value), gilt = neu !== null && neu >= feld.min && neu <= feld.max ? neu : undefined
          setBekannt(gilt)
          setzen(gilt)
        }} />
      <small>{gut ? feld.einheit : `${alsText(feld.min)} bis ${alsText(feld.max)}`}</small>
    </span>
  )
}

function Eintrag({ feld, wert, setzen }: { feld: Feld; wert: Wert | undefined; setzen: (w: Wert | undefined) => void }) {
  const id = useId()
  if (feld.art === 'schalter') return <label className="haken" title={feld.hilfe}><input type="checkbox" checked={wert === true} onChange={(e) => setzen(e.target.checked || undefined)} />{feld.name}</label>
  return (
    <div className={`feld ${feld.art === 'text' && feld.lang ? 'lang' : ''}`} title={feld.hilfe}>
      <label htmlFor={id}>{feld.name}</label>
      {feld.art === 'zahl' ? <Zahl feld={feld} id={id} wert={wert} setzen={setzen} />
        : feld.art === 'wahl' ? <select id={id} value={alsText(wert)} onChange={(e) => setzen(e.target.value || undefined)}><option value="">Vorgabe</option>{Object.entries(feld.optionen).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        : feld.art === 'farbe' ? <span className="farbwahl">
            <input id={id} type="color" className={wert ? '' : 'leer'} value={String(wert ?? '#000000')} onChange={(e) => setzen(e.target.value)} />
            {wert ? <button type="button" className="knopf" title="Farbe entfernen" aria-label={`${feld.name} entfernen`} onClick={() => setzen(undefined)}><Symbol name="zu" groesse={11} /></button> : <small>Vorgabe</small>}
          </span>
        : feld.lang ? <textarea id={id} rows={3} spellCheck={false} value={String(wert ?? '')} onChange={(e) => setzen(e.target.value || undefined)} />
        : <><input id={id} spellCheck={false} list={feld.vorschlaege && `${id}-l`} value={String(wert ?? '')} placeholder={feld.beispiel} onChange={(e) => setzen(e.target.value || undefined)} />
            {feld.vorschlaege && <datalist id={`${id}-l`}>{feld.vorschlaege.map((v) => <option key={v} value={v} />)}</datalist>}</>}
    </div>
  )
}

export function Formular({ angaben, aendern }: { angaben: Angaben; aendern: (tun: (a: Angaben) => Angaben) => void }) {
  return (
    <div className="formular">
      {GRUPPEN.map((g) => {
        const felder = g.felder.filter((f) => NUR[f.id]?.(angaben) ?? true), voll = felder.filter((f) => angaben[f.id] !== undefined).length
        return (
          <details key={g.name} open={OFFEN.includes(g.name)}>
            <summary><Symbol name="klappe" groesse={12} />{g.name}{voll > 0 && <small>{voll} ausgefüllt</small>}</summary>
            <div className="felder">
              {felder.map((f) => <Eintrag key={f.id} feld={f} wert={angaben[f.id]} setzen={(w) => aendern(({ [f.id]: _, ...rest }) => (w === undefined ? rest : { ...rest, [f.id]: w }))} />)}
            </div>
          </details>
        )
      })}
    </div>
  )
}
