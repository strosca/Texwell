// Risikotest 2: das echte Claude Code im eingebetteten Terminal. Noch ohne Snapshots und Diff,
// die folgen in Meilenstein 5. Die Ausgabe wird nur angezeigt, nie ausgewertet.
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { useProjekt } from '../projekt/projekt'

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

export function ClaudeReiter() {
  const projekt = useProjekt((s) => s.projekt)
  const [laeuft, setLaeuft] = useState(false)
  const [breite, setBreite] = useState(0)
  const halter = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!laeuft || !projekt) return
    const term = new Terminal({ fontFamily: farbe('--schrift-terminal'), fontSize: 13, theme: farben(), cursorBlink: true })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(halter.current!)
    fit.fit()
    setBreite(term.cols)
    let weg = false
    term.onData((t) => void rust.claudeEingabe(t).catch(melden))
    term.onResize(({ cols, rows }) => {
      setBreite(cols)
      void rust.claudeGroesse(cols, rows)
    })
    let uhr: ReturnType<typeof setTimeout>
    const groesse = new ResizeObserver(() => {
      clearTimeout(uhr)
      // Ein eingeklappter Slot hat keine Größe. Dann bleibt das Terminal, wie es ist.
      uhr = setTimeout(() => halter.current?.clientWidth && halter.current.clientHeight && fit.fit(), 80)
    })
    groesse.observe(halter.current!)
    const beendet = () => !weg && setLaeuft(false)
    rust
      .claudeStarten(projekt.pfad, term.cols, term.rows, (b) => (b.length ? term.write(b) : beendet()))
      .catch(() => {
        melden('Claude Code wurde nicht gefunden. Installiere es in PowerShell mit „irm https://claude.ai/install.ps1 | iex“ und starte Texwell neu.')
        beendet()
      })
    term.focus()
    return () => {
      weg = true
      clearTimeout(uhr)
      groesse.disconnect()
      void rust.claudeBeenden()
      term.dispose()
    }
  }, [laeuft, projekt])

  if (!laeuft)
    return (
      <div className="leer" style={{ background: 'var(--flaeche-chat)' }}>
        <p>Hier läuft später Claude Code. Zum Ausprobieren kannst du es schon starten. Claude arbeitet dann mit deinen echten Dateien, und Snapshots gibt es noch nicht.</p>
        <button className="knopf haupt" onClick={() => setLaeuft(true)}>Claude testweise starten</button>
      </div>
    )
  return (
    <div className="claude">
      <div className="leiste">
        <span className="fuellung">Breite: {breite} Zeichen</span>
        <button className="knopf" onClick={() => setLaeuft(false)}>Beenden</button>
      </div>
      <div className="terminal" ref={halter} />
    </div>
  )
}
