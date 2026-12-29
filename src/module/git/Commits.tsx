// Die letzten Commits als Graph, ganz oben das, was noch in keinem steckt.
import type { GitUebersicht } from '../../gemeinsam/rust'
import { Aeste, platz, ZEILE } from '../historie/Aeste'
import { graph, type Knoten } from '../historie/graph'
import { wann } from '../historie/historie'

const JETZT = -1
const mehrzahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`

export function Commits({ u }: { u: GitUebersicht }) {
  const nummer = new Map(u.commits.map((c, i) => [c.id, i]))
  // Der neueste Commit, der hier schon da ist, ist der jetzige.
  const spitze = u.commits.findIndex((c) => c.hier), fremd = u.commits.findIndex((c) => !c.hier)
  const offen = u.aenderungen.length > 0 || u.zusammenfuehren
  const knoten: Knoten[] = u.commits.map((c, id) => {
    const [erster, ...weitere] = c.eltern.map((e) => nummer.get(e)).filter((e) => e !== undefined)
    return { id, eltern: erster ?? null, weitere }
  })
  if (offen) knoten.unshift({ id: JETZT, eltern: spitze < 0 ? null : spitze, weitere: u.zusammenfuehren && fremd >= 0 ? [fremd] : [] })
  const g = graph(knoten, offen ? JETZT : spitze)
  const zeile = { paddingLeft: platz(g), height: ZEILE }
  return (
    <>
      <div className="commitkopf">
        <h2>Commits</h2>
        {u.adresse && u.voraus > 0 && <small>{mehrzahl(u.voraus, 'Commit', 'Commits')} noch nicht auf GitHub</small>}
      </div>
      {!u.commits.length && <p className="nichts">Noch kein Commit. Beschreib kurz, was du geändert hast, und klick auf „Commit“. Danach kannst du ihn mit „Push“ hochladen.</p>}
      {knoten.length > 0 && (
        <div className="zeitleiste">
          <Aeste g={g} jetzt={offen ? 0 : -1} kopf={offen ? -1 : spitze} />
          <ul aria-label="Commits">
            {offen && <li className="stand" style={zeile}><b><span>Jetzt</span></b><small>{mehrzahl(u.aenderungen.length, 'Datei', 'Dateien')} noch in keinem Commit</small></li>}
            {u.commits.map((c) => (
              <li key={c.id} className="stand" style={zeile}>
                <b title={c.titel}><span>{c.titel}</span></b>
                <small>{wann(c.zeit)}{u.adresse && (!c.hier ? ', auf GitHub, noch nicht hier' : c.oben ? ', auf GitHub' : ', nur hier')}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
