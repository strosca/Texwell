// Risikotest 3: LTeX+ mit rund 100 deutschen Seiten in fünf Kapiteldateien.
// Aufruf: node hundert-seiten.mjs <Pfad zu ltex-ls-plus(.bat)>
import { spawn, execSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'

const saetze = [
  'Die Messung wurde an drei aufeinanderfolgenden Tagen wiederholt.',
  'Dabei zeigte sich, dass die Temperatur $T(x,t)$ mit der Tiefe abnimmt.',
  'Wie \\textcite{muster2020} beschreibt, hängt der Verlauf von der Frequenz $\\omega$ ab.',
  'Für kleine Werte von $x$ gilt die Näherung aus Gleichung~\\eqref{eq:waerme}.',
  'Der Aufbau besteht aus einer Heizplatte, einem Sensor und einem Rechner.',
  'Abbildung~\\ref{fig:profil} zeigt den gemessenen Verlauf im Vergleich zum Modell.',
  'Die Abweichung beträgt höchstens fünf Prozent \\cite[S.~12]{muster2020}.',
  'Aus diesem Grund wurde das Material vor jeder Messung sorgfältig getrocknet.',
  'Ein weiterer Vorteil des Verfahrens ist der geringe Aufwand.',
  'Im folgenden Abschnitt werden die Ergebnisse ausführlich diskutiert.',
  'Der Einfluss der Umgebung konnte nicht vollständig ausgeschlossen werden.',
  'Trotzdem stimmen Theorie und Experiment gut überein.',
]
let zufall = 7
const naechste = (n) => (zufall = (zufall * 1103515245 + 12345) % 2147483648) % n
function kapitel(nr) {
  const teile = [`\\chapter{Kapitel ${nr}}`, 'Hier steht ein Tippfeler im Text.']
  for (let abschnitt = 1; abschnitt <= 100; abschnitt++) {
    if (abschnitt % 10 === 1) teile.push(`\\section{Abschnitt ${abschnitt}}`)
    teile.push(`Absatz ${abschnitt} beginnt hier. ` + Array.from({ length: 6 }, () => saetze[naechste(saetze.length)]).join('\n'))
    if (abschnitt % 5 === 0) teile.push('\\begin{equation}\n  \\frac{\\partial T}{\\partial t} = a \\frac{\\partial^2 T}{\\partial x^2}\n\\end{equation}')
  }
  return teile.join('\n\n')
}

const start = performance.now()
const server = spawn(process.argv[2], [], { stdio: ['pipe', 'pipe', 'inherit'], shell: process.platform === 'win32' })
let puffer = Buffer.alloc(0), id = 0
const antworten = new Map(), funde = new Map()
const senden = (m) => { const s = JSON.stringify({ jsonrpc: '2.0', ...m }); server.stdin.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`) }
const fragen = (method, params) => new Promise((ok) => { antworten.set(++id, ok); senden({ id, method, params }) })
const einstellung = { language: 'de-DE', enabled: ['latex'], checkFrequency: 'edit' }
server.stdout.on('data', (d) => {
  puffer = Buffer.concat([puffer, d])
  for (;;) {
    const kopf = puffer.indexOf('\r\n\r\n'); if (kopf < 0) return
    const laenge = +/Content-Length: (\d+)/i.exec(puffer.subarray(0, kopf))[1]
    if (puffer.length < kopf + 4 + laenge) return
    const m = JSON.parse(puffer.subarray(kopf + 4, kopf + 4 + laenge)); puffer = puffer.subarray(kopf + 4 + laenge)
    if (m.method === 'workspace/configuration') senden({ id: m.id, result: m.params.items.map(() => einstellung) })
    else if (m.method === 'ltex/workspaceSpecificConfiguration') senden({ id: m.id, result: m.params.items.map(() => ({})) })
    else if (m.method === 'textDocument/publishDiagnostics') funde.get(m.params.uri)?.(m.params.diagnostics)
    else if (m.id !== undefined && m.method) senden({ id: m.id, result: null })
    else if (m.id !== undefined) antworten.get(m.id)?.(m.result)
  }
})
const warten = (uri, tun) => new Promise((ok) => { const t = performance.now(); funde.set(uri, (d) => { funde.delete(uri); ok({ sek: (performance.now() - t) / 1000, d }) }); tun() })
const speicher = () => process.platform === 'win32'
  ? +execSync('powershell -NoProfile -Command "[math]::Round((Get-Process java | Measure-Object WorkingSet64 -Sum).Sum / 1MB)"').toString()
  : Math.round(execSync('ps -C java -o rss=').toString().split('\n').reduce((a, b) => a + +b, 0) / 1024)

await fragen('initialize', { processId: process.pid, rootUri: null, capabilities: { workspace: { configuration: true } }, initializationOptions: { customCapabilities: { workspaceSpecificConfiguration: true } } })
senden({ method: 'initialized', params: {} })
const bereit = (performance.now() - start) / 1000
const zeilen = [], alle = new Map()
let texte = [], woerter = 0
for (let nr = 1; nr <= 5; nr++) {
  const text = kapitel(nr), uri = `file:///C:/Pr%C3%BCfung/kapitel-${nr}.tex`
  texte.push(text); woerter += text.split(/\s+/).length
  const { sek, d } = await warten(uri, () => senden({ method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: 'latex', version: 1, text } } }))
  for (const f of d) alle.set(f.message, (alle.get(f.message) ?? 0) + 1)
  const tippfehler = d.some((f) => text.split('\n')[f.range.start.line].slice(f.range.start.character, f.range.end.character) === 'Tippfeler')
  zeilen.push(`| Kapitel ${nr} öffnen | ${sek.toFixed(1)} s | ${d.length} Funde, Tippfehler ${tippfehler ? 'erkannt' : 'NICHT erkannt'} |`)
}
const uri = 'file:///C:/Pr%C3%BCfung/kapitel-3.tex'
for (let i = 0; i < 3; i++) {
  texte[2] = texte[2].replace('Absatz 50 beginnt hier.', `Absatz 50 beginnt hier. Neuer Satz Nummer ${i} steht hier.`)
  const { sek } = await warten(uri, () => senden({ method: 'textDocument/didChange', params: { textDocument: { uri, version: i + 2 }, contentChanges: [{ text: texte[2] }] } }))
  zeilen.push(`| Änderung ${i + 1} in Kapitel 3 | ${sek.toFixed(1)} s | |`)
}
const bericht = `LTeX+: ${woerter} Wörter in 5 Kapiteln, bereit nach ${bereit.toFixed(1)} s, Speicher ${speicher()} MB\n\n| Schritt | Dauer | Ergebnis |\n|---|---|---|\n${zeilen.join('\n')}\n\nMeldungen:\n${[...alle].map(([m, n]) => `- ${n}× ${m}`).join('\n')}\n`
console.log(bericht)
if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, bericht)
senden({ id: 9999, method: 'shutdown' }); senden({ method: 'exit' })
setTimeout(() => process.exit(0), 1500)
