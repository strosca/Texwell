// Claude Code im echten Terminal, für alles, was im Chat nicht geht, etwa die Anmeldung.
// Die Ausgabe wird nur angezeigt, nie ausgewertet.
import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm } from '@xterm/xterm'
import { useEffect, useRef } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { useProjekt } from '../projekt/projekt'
import { useClaude, zumChat } from './chat'

const farbe = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
/** Die Farben des Windows-Terminals. So sieht Claude Code hier aus wie sonst auch. */
const farben = () => ({
  background: farbe('--terminal-grund'),
  foreground: farbe('--terminal-tinte'),
  cursor: farbe('--terminal-tinte'),
  selectionBackground: farbe('--terminal-auswahl'),
  ...Object.fromEntries(ANSI.flatMap((n) => [n, `bright${n[0].toUpperCase()}${n.slice(1)}`]).map((n) => [n, farbe(`--terminal-${n}`)])),
})

export function Terminal() {
  const halter = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const projekt = useProjekt.getState().projekt
    if (!projekt) return
    const term = new XTerm({ fontFamily: farbe('--schrift-terminal'), fontSize: 13, theme: farben(), cursorBlink: true })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(halter.current!)
    let weg = false, gestartet = false
    term.onData((t) => void rust.claudeEingabe(t).catch(melden))
    term.onResize(({ cols, rows }) => void rust.claudeGroesse(cols, rows))
    const starten = () => {
      gestartet = true
      rust
        .claudeStarten(projekt.pfad, useClaude.getState().sitzung, term.cols, term.rows, (b) => {
          if (weg) return
          if (b.length) term.write(b)
          else zumChat()
        })
        .catch((e) => { melden(e); if (!weg) zumChat() })
      term.focus()
    }
    // Erst starten, wenn die Ebene fertig aufgeklappt ist. Sonst beginnt Claude mit der falschen Größe.
    let uhr: ReturnType<typeof setTimeout>
    const groesse = new ResizeObserver(() => {
      clearTimeout(uhr)
      uhr = setTimeout(() => {
        if (!halter.current?.clientWidth || halter.current.clientHeight < 60) return
        fit.fit()
        if (!gestartet) starten()
      }, 80)
    })
    groesse.observe(halter.current!)
    return () => {
      weg = true
      clearTimeout(uhr)
      groesse.disconnect()
      term.dispose()
    }
  }, [])
  return <div className="terminal" ref={halter} />
}
