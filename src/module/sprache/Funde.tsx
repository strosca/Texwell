import { melden } from '../../gemeinsam/meldung'
import { Symbol } from '../../gemeinsam/Symbol'
import { dokument } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { useKompilieren } from '../kompilieren/kompilieren'
import { projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'
import { einrichtenFragen, nochmal, spracheinstellungen, useSprache, type Eintrag } from './sprache'
import { istRechtschreibung, SPRACHEN } from './text'
import { fundeIn } from './unterstreichen'

const zahl = (n: number) => `${n} ${n === 1 ? 'Fund' : 'Funde'}`

/** Seit der Prüfung kann sich der Text verschoben haben, deshalb zählt die Stelle im Editor. */
async function hin(pfad: string, f: Eintrag) {
  const view = dokument(pfad)?.view
  const da = view && fundeIn(view.state).find((x) => x.diagnose === f.diagnose)
  if (!view || !da) return springen(pfad, f.zeile)
  const zeile = view.state.doc.lineAt(da.von)
  await springen(pfad, zeile.number, da.von - zeile.from, Math.min(da.bis, zeile.to) - zeile.from)
}

/** Alle Funde in den offenen Dateien, unten über der Statusleiste. */
export function Funde() {
  const { funde, listeOffen } = useSprache()
  if (!listeOffen) return null
  const dateien = Object.entries(funde).filter(([, f]) => f.length)
  return (
    <section className="probleme" aria-label="Rechtschreibung und Grammatik">
      <div className="kopfzeile">
        <b>{zahl(dateien.reduce((n, [, f]) => n + f.length, 0))} in den offenen Dateien</b>
        <span className="fuellung" />
        <button className="knopf" aria-label="Liste ausblenden" title="Liste ausblenden" onClick={() => useSprache.setState({ listeOffen: false })}><Symbol name="zu" groesse={12} /></button>
      </div>
      <div className="inhalt">
        {dateien.flatMap(([pfad, liste]) => liste.map((f, i) => (
          <button key={`${pfad} ${i}`} className={`problem ${istRechtschreibung(f.regel) ? 'schreibfehler' : 'warnung'}`} title={`${pfad}, Regel ${f.regel}`} onClick={() => void hin(pfad, f).catch(melden)}>
            <span className="marke" />
            <span className="satz"><b>{f.stelle.length > 60 ? `${f.stelle.slice(0, 60)}…` : f.stelle}</b> {f.meldung}</span>
            <small>{pfad.split('/').pop()}, Zeile {f.zeile}</small>
          </button>
        )))}
      </div>
    </section>
  )
}

/** In der Statusleiste: in welcher Sprache dieses Projekt geprüft wird. */
export function Sprachwahl() {
  useProjekt((s) => s.einstellungen)
  const { da, sprache } = useSprache()
  if (!da || !spracheinstellungen().an) return null
  const erkannt = sprache && sprache !== 'aus' ? SPRACHEN[sprache] : ''
  const wahl = projekteinstellungen().sprache ?? ''
  return (
    <select className="teil sprachwahl" aria-label="Sprache der Rechtschreibprüfung" title="Sprache der Rechtschreibprüfung in diesem Projekt" value={wahl} onChange={(e) => void projekteinstellungenMerken({ sprache: e.target.value || null }).catch(melden)}>
      <option value="">{wahl || !erkannt ? 'Sprache automatisch' : `${erkannt}, automatisch`}</option>
      {Object.entries(SPRACHEN).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      <option value="aus">Nicht prüfen</option>
    </select>
  )
}

/** In der Statusleiste: Kreis beim Prüfen, danach Haken oder Zahl der Funde. */
export function Sprachstand() {
  const { da, einrichten, schritt, anteil, prueft, fehler, sprache, funde, listeOffen } = useSprache()
  if (einrichten) {
    const prozent = anteil === null ? undefined : Math.round(anteil * 100)
    return (
      <span className="teil" title={schritt}>
        <i className="kreis" />
        <span className={`balken ${prozent === undefined ? 'unbekannt' : ''}`} role="progressbar" aria-label="Rechtschreibprüfung" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prozent}><i style={{ width: prozent === undefined ? undefined : `${prozent}%` }} /></span>
        {prozent !== undefined && <b>{prozent} %</b>}<span role="status">{schritt} …</span>
      </span>
    )
  }
  if (da === false) return <button className="teil" title="Rechtschreibung und Grammatik prüfen, auf deinem PC" onClick={einrichtenFragen}>Rechtschreibprüfung laden</button>
  if (fehler) return <button className="teil schlecht" title={`${fehler} Klick versucht es noch mal.`} onClick={nochmal}><i className="ampel rot" />Rechtschreibung gestoppt</button>
  if (prueft) return <span className="teil sprachstand" title="Rechtschreibung und Grammatik werden geprüft"><i className="kreis" />Prüft Text</span>
  if (!sprache || sprache === 'aus' || !Object.keys(funde).length) return null
  const n = Object.values(funde).reduce((n, f) => n + f.length, 0)
  if (!n) return <span className="teil sprachstand" title="Rechtschreibung und Grammatik in den offenen Dateien"><Symbol name="haken" groesse={13} className="gut" />Text in Ordnung</span>
  const umschalten = () => {
    useKompilieren.setState({ problemeOffen: false })
    useSprache.setState({ listeOffen: !listeOffen })
  }
  return (
    <button className="teil sprachstand" aria-expanded={listeOffen} title="Rechtschreibung und Grammatik in den offenen Dateien" onClick={umschalten}>
      <i className="ampel fund" />
      <span>{zahl(n)}</span>
      <Symbol name="klappe" groesse={11} className={listeOffen ? '' : 'auf-klappe'} />
    </button>
  )
}
