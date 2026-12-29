// Eine Datei, die hier und auf GitHub verschieden ist: Der Nutzer wählt für jede Stelle.
import { useEffect, useRef, useState } from 'react'
import { dateiOeffnen } from '../../app/anordnung'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Text } from '../../gemeinsam/rust'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { Vergleich } from '../historie/Vergleich'
import { useProjekt } from '../projekt/projekt'
import { loesen, useGit } from './git'
import { istStelle, zerlegen, zusammensetzen, type Teil, type Wahl } from './stellen'

const WAHL: Record<Wahl, string> = { meine: 'Meine', andere: 'Die von GitHub', beide: 'Beide' }
const RAND = 2

export function Konflikt({ pfad }: { pfad: string }) {
  const projekt = useProjekt((s) => s.projekt)!.pfad
  const laeuft = useGit((s) => s.laeuft)
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  const [datei, setDatei] = useState<Text | null>(null)
  const [teile, setTeile] = useState<Teil[] | null>(null)
  const [wahl, setWahl] = useState<(Wahl | undefined)[]>([])
  const [paar, setPaar] = useState<[Uint8Array, Uint8Array] | null>(null)
  const stand = useRef<string | null>(null)
  const lesen = async () => {
    await allesSichern()
    const [text, meine, andere] = await Promise.all([rust.lesen(projekt, pfad).catch(() => null), rust.gitFassung(projekt, pfad, 'meine'), rust.gitFassung(projekt, pfad, 'andere')])
    // Speichert Texwell nebenher eine andere Datei, bleibt die Wahl stehen.
    if (!text || text.stand !== stand.current) {
      stand.current = text?.stand ?? null
      setDatei(text)
      setTeile(text && zerlegen(text.text))
      setWahl([])
    }
    setPaar([meine, andere])
  }
  useEffect(() => { void lesen().catch(melden) }, [gespeichert])
  if (!paar) return null
  const stellen = teile?.filter(istStelle) ?? []
  const fertig = stellen.length > 0 && stellen.every((_, i) => wahl[i])
  const uebernehmen = async () => {
    const g = await rust.schreiben(projekt, pfad, zusammensetzen(teile!, wahl as Wahl[]), datei!.format, datei!.stand)
    if (g.art === 'konflikt') {
      await lesen()
      throw 'Die Datei hat sich inzwischen geändert. Bitte wähle noch einmal.'
    }
    await loesen(pfad, 'text')
  }
  const los = (tun: () => Promise<unknown>) => void tun().catch(melden)
  let nr = 0
  return (
    <div className="konflikt">
      <div className="ganz">
        <button className="knopf zweit" disabled={!!laeuft} title="Alles in dieser Datei so, wie es hier war" onClick={() => los(() => loesen(pfad, 'meine'))}>Ganze Datei: meine</button>
        <button className="knopf zweit" disabled={!!laeuft} title="Alles in dieser Datei so, wie es auf GitHub ist" onClick={() => los(() => loesen(pfad, 'andere'))}>Ganze Datei: die von GitHub</button>
        {datei && <button className="knopf" onClick={() => dateiOeffnen(pfad)}>Im Editor öffnen</button>}
        <span className="fuellung" />
        {stellen.length > 0 && <button className="knopf haupt" disabled={!!laeuft || !fertig} onClick={() => los(uebernehmen)}>{fertig ? 'Übernehmen' : `Noch ${stellen.filter((_, i) => !wahl[i]).length} offen`}</button>}
        {teile && datei && !stellen.length && <button className="knopf haupt" disabled={!!laeuft} title="Die Datei bleibt, wie sie jetzt ist" onClick={() => los(() => loesen(pfad, 'text'))}>So übernehmen</button>}
      </div>
      {stellen.length ? (
        <div className="stellen">
          {teile!.map((t, i) => {
            if (!istStelle(t)) {
              const rand = !i ? t.slice(-RAND) : i === teile!.length - 1 ? t.slice(0, RAND) : t.length <= 2 * RAND ? t : [...t.slice(0, RAND), '…', ...t.slice(-RAND)]
              return rand.some((z) => z.trim()) && <pre key={i} className="rand">{rand.join('\n')}</pre>
            }
            const n = nr++
            const seite = (w: 'meine' | 'andere') => (
              <button className={`seite ${wahl[n] && wahl[n] !== w && wahl[n] !== 'beide' ? 'nein' : ''}`} aria-pressed={wahl[n] === w || wahl[n] === 'beide'} onClick={() => setWahl(stellen.map((_, k) => (k === n ? w : wahl[k])))}>
                <small>{w === 'meine' ? 'Hier' : 'Auf GitHub'}</small><pre>{t[w].join('\n') || <i>nichts</i>}</pre>
              </button>
            )
            return (
              <section key={i} className="stelle" aria-label={`Stelle ${n + 1}`}>
                <div className="paar">{seite('meine')}{seite('andere')}</div>
                <div className="wahl" role="group">{(Object.keys(WAHL) as Wahl[]).map((w) => <button key={w} className="knopf" aria-pressed={wahl[n] === w} onClick={() => setWahl(stellen.map((_, k) => (k === n ? w : wahl[k])))}>{WAHL[w]}</button>)}</div>
              </section>
            )
          })}
        </div>
      ) : <Vergleich pfad={pfad} alt={{ titel: 'Hier', inhalt: paar[0].length ? paar[0] : null }} neu={{ titel: 'Auf GitHub', inhalt: paar[1].length ? paar[1] : null }} />}
    </div>
  )
}
