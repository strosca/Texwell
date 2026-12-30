// Knopf in der Statusleiste. Er erscheint, wenn der Formatierer an der offenen Datei etwas ändern würde.
import { useEffect, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import { dokument, useCursor, useDokumente } from '../editor/dokumente'
import { useProjekt } from '../projekt/projekt'
import { formatieren, unordentlich } from './formatieren'

const PAUSE = 700

export function Formatierhinweis() {
  const an = useProjekt((s) => s.einstellungen.formatierHinweis) ?? true
  const { aktiv, offen, gespeichertUm } = useDokumente()
  const cursor = useCursor(), stand = offen[aktiv]
  const [stellen, setStellen] = useState({ pfad: '', zahl: 0 })
  // Erst nach einer Pause, damit das Tippen nicht darauf wartet. Der Cursor bewegt sich bei jeder Änderung mit.
  useEffect(() => {
    if (!an) return
    const uhr = setTimeout(() => {
      const zahl = unordentlich(aktiv)
      setStellen((alt) => (alt.pfad === aktiv && alt.zahl === zahl ? alt : { pfad: aktiv, zahl }))
    }, PAUSE)
    return () => clearTimeout(uhr)
  }, [an, aktiv, stand, cursor, gespeichertUm])
  if (!an || !stellen.zahl || stellen.pfad !== aktiv) return null
  const klick = () => {
    formatieren()
    setStellen({ pfad: aktiv, zahl: 0 })
    dokument(aktiv)?.view.focus()
  }
  return (
    <button className="teil" title={`Einzüge und Umbrüche in Ordnung bringen, ${stellen.zahl === 1 ? 'eine Stelle' : `${stellen.zahl} Stellen`} (Strg+Alt+F). Das PDF ändert sich dadurch nicht.`} onClick={klick}>
      <Symbol name="gliederung" groesse={13} />Formatieren
    </button>
  )
}
