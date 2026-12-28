// Prüft die Oberfläche im Browser mit der Attrappe. Aufruf: node tests/fenster/oberflaeche.mjs [Bilderordner]
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const bilder = process.argv[2]
const server = await preview({ preview: { port: 4179 } })
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PFAD || undefined })
const seite = await browser.newPage({ viewport: { width: 1440, height: 900 } })
seite.setDefaultTimeout(5000)
const pannen = []
seite.on('pageerror', (e) => pannen.push(String(e)))
seite.on('console', (m) => m.type() === 'error' && pannen.push(m.text()))
await seite.addInitScript({ path: new URL('attrappe.js', import.meta.url).pathname })
const bild = (name) => bilder && seite.screenshot({ path: `${bilder}/${name}.png` })
const reiter = (text) => seite.locator('.dv-tab', { hasText: text })
const zeile = (text) => seite.locator('.baum .zeile', { hasText: text }).first()
const kasten = async (l) => (await l.boundingBox()) ?? assert.fail('nicht sichtbar')
const slot = (text) => seite.locator('.dv-groupview', { has: reiter(text) })
const zuSehen = async (text) => { await seite.waitForTimeout(150); const b = await slot(text).boundingBox(); return !!b && b.width > 50 && b.height > 50 }
const datei = (pfad) => seite.evaluate((p) => window.dateien[p], pfad)
const schritt = async (name, tun) => { await tun(); console.log('ok  ' + name) }
const ziehen = async (von, x, y) => {
  const a = await kasten(von)
  await seite.mouse.move(a.x + a.width / 3, a.y + a.height / 2)
  await seite.mouse.down()
  await seite.mouse.move(a.x + a.width / 3 + 12, a.y + a.height / 2 + 6, { steps: 4 })
  await seite.mouse.move(x, y, { steps: 12 })
  await seite.waitForTimeout(150)
  if (bilder) await bild('ziehen')
  await seite.mouse.up()
  await seite.waitForTimeout(300)
}

try {
  await seite.goto('http://localhost:4179')
  await schritt('Start öffnet Projekt und main.tex', async () => {
    await reiter('main.tex').waitFor()
    for (const n of ['Dateien', 'Gliederung', 'PDF', 'Claude']) assert(await reiter(n).isVisible(), n)
  })
  await schritt('Datei öffnen, Gliederung springt', async () => {
    await zeile('03-theorie.tex').click()
    await reiter('03-theorie.tex').waitFor()
    await zeile('Randbedingungen').waitFor()
    await bild('hell')
    await zeile('Eindringtiefe').click()
    await seite.keyboard.type('X')
    await seite.locator('.dv-active-tab .punkt').waitFor()
  })
  await schritt('Autosave', async () => {
    await seite.waitForFunction(() => window.dateien['kapitel/03-theorie.tex'].includes('X\\section{Eindringtiefe}'), null, { timeout: 3000 })
    await seite.getByText('gespeichert', { exact: false }).first().waitFor()
  })
  await schritt('Strg+S speichert sofort', async () => {
    await seite.keyboard.type('Y')
    await seite.keyboard.press('Control+s')
    await seite.waitForFunction(() => window.dateien['kapitel/03-theorie.tex'].includes('XY'), null, { timeout: 500 })
  })
  await schritt('Änderung von außen wird still übernommen', async () => {
    const neu = (await datei('kapitel/03-theorie.tex')).replace('Grundlagen folgen', 'Grundlagen stehen in')
    await seite.evaluate((t) => window.vonAussen('kapitel/03-theorie.tex', t), neu)
    await seite.locator('.cm-content:visible', { hasText: 'Grundlagen stehen in' }).waitFor()
  })
  await schritt('Konflikt fragt nach, beide Fassungen bleiben', async () => {
    await seite.keyboard.type('MEINS')
    await seite.evaluate(() => window.vonAussen('kapitel/03-theorie.tex', 'FREMD'))
    const balken = seite.locator('.balken')
    await balken.waitFor()
    await bild('konflikt')
    await seite.waitForTimeout(1300)
    assert.equal(await datei('kapitel/03-theorie.tex'), 'FREMD')
    assert((await seite.evaluate(() => window.entwuerfe['kapitel/03-theorie.tex'])).includes('MEINS'))
    await balken.getByText('Beide behalten').click()
    await reiter('03-theorie (meine Fassung).tex').waitFor()
    assert((await datei('kapitel/03-theorie (meine Fassung).tex')).includes('MEINS'))
    assert.equal(await datei('kapitel/03-theorie.tex'), 'FREMD')
  })
  await schritt('Reiter schließen', async () => {
    await reiter('meine Fassung').locator('.zu').click()
    await reiter('meine Fassung').waitFor({ state: 'detached' })
  })
  await schritt('Datei nach rechts ziehen teilt den Slot', async () => {
    const b = await kasten(slot('main.tex'))
    await ziehen(reiter('main.tex'), b.x + b.width - 12, b.y + b.height / 2)
    const [a, c] = [await kasten(slot('main.tex')), await kasten(slot('03-theorie.tex'))]
    assert(a.x > c.x + c.width - 2 && Math.abs(a.y - c.y) < 2, 'nebeneinander')
  })
  await schritt('Claude unter das PDF ziehen', async () => {
    const b = await kasten(slot('PDF'))
    await ziehen(reiter('Claude'), b.x + b.width / 2, b.y + b.height - 12)
    const [p, c] = [await kasten(slot('PDF')), await kasten(slot('Claude'))]
    assert(c.y > p.y + p.height - 2 && Math.abs(c.x - p.x) < 2, 'untereinander')
  })
  await schritt('Gliederung zu Dateien in denselben Slot', async () => {
    const b = await kasten(slot('Dateien'))
    await ziehen(reiter('Gliederung'), b.x + b.width / 2, b.y + b.height / 2)
    assert.equal(await slot('Dateien').locator('.dv-tab').count(), 2)
    await bild('umgebaut')
  })
  await schritt('Trenner ziehen ändert die Breite', async () => {
    const b = await kasten(slot('Dateien'))
    await seite.mouse.move(b.x + b.width + 4, b.y + 300)
    await seite.mouse.down()
    await seite.mouse.move(b.x + b.width + 84, b.y + 300, { steps: 5 })
    // Lädt den Dateibaum neu. Das darf die Breite nicht mitten im Ziehen zurücksetzen.
    await seite.evaluate(() => { dispatchEvent(new Event('focus')) })
    await seite.waitForTimeout(150)
    await seite.mouse.up()
    assert(Math.abs((await kasten(slot('Dateien'))).width - b.width - 80) < 6)
  })
  await schritt('Slot einklappen, Neustart merkt sich alles', async () => {
    await seite.locator('.kopf').getByText('PDF').click()
    assert(!(await zuSehen('PDF')))
    const vorher = await kasten(slot('Dateien'))
    await seite.waitForTimeout(600)
    await seite.reload()
    await reiter('main.tex').waitFor()
    await seite.waitForTimeout(300)
    assert(!(await zuSehen('PDF')), 'PDF bleibt eingeklappt')
    assert(Math.abs((await kasten(slot('Dateien'))).width - vorher.width) < 3, 'Breite')
    assert.equal(await slot('Dateien').locator('.dv-tab').count(), 2)
    await seite.locator('.kopf').getByText('PDF').click()
    assert(await zuSehen('PDF'), 'PDF kommt zurück')
  })
  await schritt('Umbenennen führt den Reiter mit', async () => {
    await reiter('Dateien').click()
    await zeile('main.tex').click({ button: 'right' })
    await seite.locator('.menue').getByText('Umbenennen').click()
    await seite.locator('dialog input').fill('Größe ü.tex')
    await seite.keyboard.press('Enter')
    await reiter('Größe ü.tex').waitFor()
    assert.equal(await datei('main.tex'), undefined)
    assert.equal(await seite.locator('dialog').count(), 0)
  })
  await schritt('Datei in Ordner ziehen', async () => {
    await zeile('literatur.bib').dragTo(zeile('kapitel'))
    await seite.waitForFunction(() => 'kapitel/literatur.bib' in window.dateien)
  })
  await schritt('Löschen fragt nach und schließt den Reiter', async () => {
    await zeile('Größe ü.tex').focus()
    await seite.keyboard.press('Delete')
    await seite.locator('dialog').getByText('In den Papierkorb', { exact: true }).click()
    await reiter('Größe ü.tex').waitFor({ state: 'detached' })
  })
  await schritt('Letzte Datei schließen zeigt den leeren Editor', async () => {
    await reiter('03-theorie.tex').locator('.zu').click()
    await seite.getByText('Wähle links eine Datei aus.').waitFor()
  })
  await schritt('Zurücksetzen und Dunkelmodus', async () => {
    await seite.getByLabel('Anordnung zurücksetzen').click()
    await seite.getByLabel('Hell oder dunkel').click()
    await zeile('01-einleitung.tex').click()
    await seite.waitForTimeout(300)
    await bild('dunkel')
  })
  assert.deepEqual(pannen, [])
  console.log('Alles bestanden')
} catch (e) {
  await bild('fehler')
  console.error(e, pannen)
  process.exitCode = 1
} finally {
  await browser.close()
  server.httpServer.close()
}
