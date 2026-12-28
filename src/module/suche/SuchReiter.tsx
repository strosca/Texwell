import { useDeferredValue, useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import type { Projekttext } from '../../gemeinsam/rust'
import { useDokumente } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { HOECHSTENS, suchen, type Treffer } from './suchen'

/** Kurzer Ausschnitt, damit der Treffer auch in langen Zeilen zu sehen ist. */
function Ausschnitt({ t }: { t: Treffer }) {
  const ab = Math.max(0, t.von - 24)
  return <span>{ab > 0 && '…'}{t.text.slice(ab, t.von).trimStart()}<mark>{t.text.slice(t.von, t.bis)}</mark>{t.text.slice(t.bis, t.bis + 120)}</span>
}

export function SuchReiter() {
  const [wort, setWort] = useState('')
  const [gross, setGross] = useState(false)
  const [regex, setRegex] = useState(false)
  const [alle, setAlle] = useState<Projekttext[]>([])
  const spaeter = useDeferredValue(wort)
  const baum = useProjekt((s) => s.baum)
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  useEffect(() => {
    let weg = false
    texte().then((t) => !weg && setAlle(t)).catch(melden)
    return () => { weg = true }
  }, [spaeter, baum, gespeichert])

  let treffer: Treffer[] = [], falsch = ''
  try { treffer = suchen(alle, spaeter, { gross, regex }) } catch { falsch = 'Dieser Regex ist ungültig.' }
  const dateien = Map.groupBy(treffer, (t) => t.pfad)
  return (
    <section className="suche" aria-label="Suche im Projekt">
      <input autoFocus aria-label="Im Projekt suchen" placeholder="Im Projekt suchen" value={wort} spellCheck={false} onChange={(e) => setWort(e.target.value)} />
      <div className="wahl">
        <button className="knopf" aria-pressed={gross} title="Groß- und Kleinschreibung beachten" onClick={() => setGross(!gross)}>Aa</button>
        <button className="knopf" aria-pressed={regex} title="Regulärer Ausdruck" onClick={() => setRegex(!regex)}>.*</button>
        <span role="status">{falsch || (spaeter && (treffer.length ? `${treffer.length >= HOECHSTENS ? 'über ' : ''}${treffer.length} Treffer` : 'Kein Treffer'))}</span>
      </div>
      <div className="liste">
        {[...dateien].map(([pfad, liste]) => (
          <div key={pfad}>
            <h3 title={pfad}>{pfad}</h3>
            {liste.map((t, i) => (
              <button key={i} className="zeile" title={t.text.trim()} onClick={() => void springen(t.pfad, t.zeile, t.von, t.bis).catch(melden)}>
                <small>{t.zeile}</small><Ausschnitt t={t} />
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
