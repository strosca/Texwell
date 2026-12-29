// Zeigt, was `melden` meldet: über der Statusleiste, ohne etwas zu verschieben.
import { useEffect, useState } from 'react'
import { meldungWeg, useMeldung } from './meldung'

export function Hinweis() {
  const { text, nr } = useMeldung()
  const [liest, setLiest] = useState(false)
  useEffect(() => {
    if (!text || liest) return
    // Lange Texte brauchen mehr Zeit. Unter der Maus bleibt der Hinweis stehen.
    const uhr = setTimeout(meldungWeg, Math.min(16000, 4000 + text.length * 60))
    return () => clearTimeout(uhr)
  }, [text, nr, liest])
  useEffect(() => { if (!text) setLiest(false) }, [text])
  return text && (
    <button key={nr} className="meldung" role="status" title="Klick blendet aus" onClick={meldungWeg} onPointerEnter={() => setLiest(true)} onPointerLeave={() => setLiest(false)}>{text}</button>
  )
}
