// Prüft die echte App unter Windows über die Fernsteuerung von WebView2.
// Die Fernsteuerung schaltet .github/workflows/windows.yml über die Registry ein.
// Aufruf: node tests/fenster/windows.mjs <Pfad zu texwell.exe>
// Überschreibt die Einstellungen von Texwell, also nur auf Testrechnern ausführen.
import assert from 'node:assert/strict'
import { execSync, spawn } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as warte } from 'node:timers/promises'
import { chromium } from 'playwright-core'

if (!process.env.CI) throw new Error('Nur für Testrechner: Der Test ersetzt die Einstellungen von Texwell.')
const exe = process.argv[2]
const basis = join(tmpdir(), 'OneDrive - Universität Köln')
const projekt = join(basis, 'Prüfung Öko ß')
const einstellungen = join(process.env.APPDATA, 'de.texwell.app', 'einstellungen.json')
const imProjekt = (...p) => join(projekt, ...p)
const lesen = (...p) => readFileSync(imProjekt(...p), 'utf8')
rmSync(basis, { recursive: true, force: true })
mkdirSync(imProjekt('Kapitel ü'), { recursive: true })
mkdirSync(join(einstellungen, '..'), { recursive: true })
writeFileSync(imProjekt('main.tex'), '\\documentclass{article}\r\n\\begin{document}\r\nGröße\r\n\\end{document}\r\n')
writeFileSync(imProjekt('Kapitel ü', 'Einführung.tex'), '\\section{Einführung}\nText\n')
// Rund 100 Seiten in einer Datei
writeFileSync(imProjekt('lang.tex'), Array.from({ length: 1500 }, (_, i) => `\\subsection{Abschnitt ${i}}\nDie Temperatur $T(x,t)$ sinkt mit der Tiefe, siehe \\cite{muster}. Übung macht den Meister, und so weiter.\n`).join('\n'))
writeFileSync(einstellungen, JSON.stringify({ zuletzt: [projekt] }))
// Statt Claude Code läuft im Terminal eine Eingabeaufforderung.
const claude = join(process.env.USERPROFILE, '.local', 'bin')
mkdirSync(claude, { recursive: true })
if (!existsSync(join(claude, 'claude.exe'))) copyFileSync(join(process.env.SystemRoot, 'System32', 'cmd.exe'), join(claude, 'claude.exe'))

const bis = async (tun, was, ms = 6000) => {
  for (const ende = Date.now() + ms; Date.now() < ende; await warte(50)) if (await tun()) return
  assert.fail(`Zeit abgelaufen: ${was}`)
}
const bericht = []
const schritt = async (name, tun) => { const info = await tun(); bericht.push(`| ${name} | ok | ${info ?? ''} |`); console.log('ok ', name, info ?? '') }

let app, browser, seite
async function starten() {
  const t = Date.now()
  app = spawn(exe, [], { env: { ...process.env, ANTHROPIC_API_KEY: 'geheim' } })
  await bis(async () => (browser = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null)), 'WebView2', 60000)
  await bis(() => (seite = browser.contexts()[0]?.pages()[0]), 'Fenster', 20000)
  seite.setDefaultTimeout(8000)
  const eintrag = seite.locator('.eintrag button').first()
  await eintrag.waitFor({ timeout: 30000 })
  const dauer = Date.now() - t
  await eintrag.dblclick()
  await seite.locator('.cm-content:visible').first().waitFor({ timeout: 30000 })
  return dauer
}
async function schliessen() {
  const zu = new Promise((ok) => app.once('exit', ok))
  execSync(`taskkill /PID ${app.pid}`) // wie das X am Fenster
  await Promise.race([zu, warte(8000).then(() => assert.fail('Fenster schließt nicht'))])
  await browser.close().catch(() => {})
}
const reiter = (text) => seite.locator('.dv-tab', { hasText: text })
const zeile = (text) => seite.locator('.baum .zeile', { hasText: text }).first()

try {
  await schritt('Startet mit der Startseite und öffnet das letzte Projekt', async () => `erster Start ${await starten()} ms`)
  await schritt('Autosave behält Windows-Zeilenenden', async () => {
    await seite.locator('.cm-content:visible').click()
    await seite.keyboard.press('Control+Home')
    await seite.keyboard.type('% Übung ß')
    await bis(() => lesen('main.tex').startsWith('% Übung ß\\documentclass{article}\r\n'), 'Autosave')
    assert(!/[^\r]\n/.test(lesen('main.tex')))
    assert.deepEqual(readdirSync(projekt).filter((n) => n.includes('~')), [])
  })
  await schritt('Umlaute im Ordner- und Dateinamen', async () => {
    await zeile('Kapitel ü').click()
    await zeile('Einführung.tex').click()
    await reiter('Einführung.tex').waitFor()
    await seite.locator('.cm-content:visible', { hasText: 'Text' }).click()
    await seite.keyboard.press('Control+End')
    await seite.keyboard.type('Ende')
    await seite.keyboard.press('Control+s')
    await bis(() => lesen('Kapitel ü', 'Einführung.tex').endsWith('Ende'), 'Strg+S')
  })
  await schritt('Änderung von außen erscheint sofort', async () => {
    writeFileSync(imProjekt('Kapitel ü', 'Einführung.tex'), 'von außen geändert\n')
    await seite.locator('.cm-content:visible', { hasText: 'von außen geändert' }).waitFor()
    writeFileSync(imProjekt('neu von außen.tex'), '')
    await zeile('neu von außen.tex').waitFor()
  })
  await schritt('Konflikt wird erkannt, nichts überschrieben', async () => {
    await seite.locator('.cm-content:visible').click()
    await seite.keyboard.type('meins')
    writeFileSync(imProjekt('Kapitel ü', 'Einführung.tex'), 'fremd\n')
    await seite.locator('.balken').waitFor()
    await warte(1300)
    assert.equal(lesen('Kapitel ü', 'Einführung.tex'), 'fremd\n')
    await seite.locator('.balken').getByText('Die von außen').click()
    await seite.locator('.cm-content:visible', { hasText: 'fremd' }).waitFor()
  })
  await schritt('Verschieben durch andere Programme', async () => {
    renameSync(imProjekt('Kapitel ü', 'Einführung.tex'), imProjekt('Kapitel ü', 'weg.tex'))
    await seite.locator('.balken').getByText('Reiter schließen').click()
    await reiter('Einführung.tex').waitFor({ state: 'detached' })
  })
  await schritt('Umbenennen und Papierkorb', async () => {
    await zeile('weg.tex').focus()
    await seite.keyboard.press('F2')
    await seite.locator('dialog input').fill('Schluss & Ausblick.tex')
    await seite.keyboard.press('Enter')
    await bis(() => existsSync(imProjekt('Kapitel ü', 'Schluss & Ausblick.tex')), 'Umbenennen')
    await seite.locator('dialog').waitFor({ state: 'detached' })
    await zeile('neu von außen.tex').focus()
    await seite.keyboard.press('Delete')
    await seite.locator('dialog').getByText('In den Papierkorb', { exact: true }).click()
    await bis(() => !existsSync(imProjekt('neu von außen.tex')), 'Löschen')
    const korb = execSync('powershell -NoProfile -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object -ComObject Shell.Application).Namespace(10).Items() | % Name"').toString()
    assert(korb.includes('neu von außen'), `Papierkorb: ${korb}`)
  })
  await schritt('Tippen in einer Datei mit rund 100 Seiten', async () => {
    await zeile('lang.tex').click()
    await reiter('lang.tex').waitFor()
    await seite.locator('.cm-content:visible', { hasText: 'Abschnitt 0' }).click()
    await seite.evaluate(() => {
      window.zeiten = []
      addEventListener('keydown', () => { const t = performance.now(); requestAnimationFrame(() => setTimeout(() => window.zeiten.push(performance.now() - t))) }, true)
    })
    await seite.keyboard.type('Die Tiefe nimmt mit der Zeit zu und bleibt dann gleich.', { delay: 40 })
    const z = (await seite.evaluate(() => window.zeiten)).sort((a, b) => a - b)
    const mitte = z[z.length >> 1], fast = z[Math.floor(z.length * 0.95)]
    assert(mitte < 60, `Tastendruck dauert ${mitte} ms`)
    return `Mitte ${mitte.toFixed(0)} ms, 95 % unter ${fast.toFixed(0)} ms`
  })
  await schritt('Terminal über ConPTY, ohne API-Schlüssel', async () => {
    // Die Eingabeaufforderung versteht den Chat nicht. Hier geht es nur um das Terminal.
    await seite.getByTitle('Claude ein- oder ausblenden').click()
    await seite.locator('dialog').getByText('Zugriff erlauben', { exact: true }).click()
    await seite.getByLabel('Nachricht an Claude').fill('/login')
    await seite.keyboard.press('Enter')
    const text = () => seite.locator('.xterm-rows').innerText()
    await bis(async () => (await text()).includes('>'), 'Eingabeaufforderung', 15000)
    await seite.keyboard.type('echo Schluessel:%ANTHROPIC_API_KEY%:Ende\r')
    await bis(async () => (await text()).includes('Schluessel:%ANTHROPIC_API_KEY%:Ende\n') || /^Schluessel:%/m.test(await text()), 'Ausgabe')
    assert(!(await text()).includes('geheim'))
    await seite.keyboard.type('exit\r')
    await seite.getByLabel('Nachricht an Claude').waitFor()
    await seite.keyboard.press('Escape')
  })
  await schritt('Neues Projekt aus eigener Vorlage', async () => {
    const rufen = (name, a) => seite.evaluate(([n, a]) => window.__TAURI_INTERNALS__.invoke(n, a), [name, a])
    await rufen('vorlage_speichern', { projekt, name: 'Größe ß' })
    const neu = await rufen('projekt_anlegen', { arbeitsordner: join(basis, 'Arbeit ü'), name: 'Neu', vorlage: 'Größe ß', eigene: true })
    assert(existsSync(join(neu, 'main.tex')) && !existsSync(join(neu, '.texwell')))
    await rufen('vorlage_loeschen', { name: 'Größe ß' })
  })
  await schritt('Schließen direkt nach dem Tippen verliert nichts', async () => {
    await reiter('lang.tex').click()
    await seite.locator('.cm-content:visible').first().click()
    await seite.keyboard.press('Control+Home')
    await seite.keyboard.type('LETZTES')
    await schliessen()
    assert(lesen('lang.tex').startsWith('LETZTES'))
  })
  await schritt('Zweiter Start merkt sich die Reiter', async () => {
    const ms = await starten()
    await reiter('lang.tex').waitFor()
    await reiter('main.tex').waitFor()
    return `${ms} ms`
  })
  if (process.argv[3]) await seite.screenshot({ path: process.argv[3] })
  await schliessen()
} catch (e) {
  console.error(e)
  bericht.push(`| Abbruch | FEHLER | ${String(e.message).split('\n')[0]} |`)
  if (process.argv[3]) await seite?.screenshot({ path: process.argv[3] }).catch(() => {})
  process.exitCode = 1
  app?.kill()
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `| Prüfung | Ergebnis | |\n|---|---|---|\n${bericht.join('\n')}\n`)
process.exit()
