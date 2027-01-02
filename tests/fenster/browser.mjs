// Gemeinsamer Teil der Bedientests: Browser, Attrappe statt Rust und kleine Helfer.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const bilder = process.argv[2]
// Jeder Test nimmt sich einen freien Port, so können mehrere gleichzeitig laufen.
const server = await preview({ preview: { port: 4179, strictPort: false } })
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PFAD || undefined })
export const seite = await browser.newPage({ viewport: { width: 1440, height: 900 } })
seite.setDefaultTimeout(5000)
const pannen = []
seite.on('pageerror', (e) => pannen.push(String(e)))
seite.on('console', (m) => m.type() === 'error' && pannen.push(m.text()))
await seite.addInitScript({ path: fileURLToPath(new URL('attrappe.js', import.meta.url)) })
export const bild = (name) => bilder && seite.screenshot({ path: `${bilder}/${name}.png` })
export const reiter = (text) => seite.locator('.dv-tab', { hasText: text })
export const zeile = (text) => seite.locator('.baum .zeile', { hasText: text }).first()
export const kasten = async (l) => (await l.boundingBox()) ?? assert.fail('nicht sichtbar')
export const slot = (text) => seite.locator('.dv-groupview', { has: reiter(text) })
export const zuSehen = async (text) => { await seite.waitForTimeout(150); const b = await slot(text).boundingBox(); return !!b && b.width > 50 && b.height > 50 }
export const datei = (pfad) => seite.evaluate((p) => window.dateien[p], pfad)
export const schritt = async (name, tun) => { await tun(); console.log('ok  ' + name) }
export const ziehen = async (von, x, y) => {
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

/** Strg und Mausrad über dem PDF. */
export const groesser = async (s, n) => {
  const b = await s.locator('.pdf-huelle').boundingBox()
  await s.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await s.keyboard.down('Control')
  for (let i = 0; i < n; i++) await s.mouse.wheel(0, -100)
  await s.keyboard.up('Control')
  await s.waitForTimeout(300)
}

export const oeffnen = async () => {
  await seite.locator('.eintrag', { hasText: 'Masterarbeit' }).locator('button').first().dblclick()
  await seite.locator('.kopf').waitFor()
}

/** Lädt die Oberfläche, führt die Schritte aus und räumt auf. */
export async function pruefen(tun) {
  try {
    await seite.goto(server.resolvedUrls.local[0])
    await tun()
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
}
