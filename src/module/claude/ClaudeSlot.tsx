// Claude als Reiter. Verlauf, Eingabe und Terminal ziehen um, statt neu zu entstehen. So geht dabei nichts verloren.
import { useLayoutEffect, useRef } from 'react'

/** Darin steckt Claude immer, ob als Ebene oder als Reiter. */
export const huelle = Object.assign(document.createElement('div'), { className: 'claude-huelle' })

export function ClaudeSlot() {
  const slot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { slot.current!.append(huelle) }, [])
  return <div className="claude-slot" ref={slot} />
}
