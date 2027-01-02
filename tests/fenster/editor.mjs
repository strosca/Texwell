// Prüft, was den Text im Editor übersichtlicher macht. Aufruf: node tests/fenster/editor.mjs [Bilderordner]
import assert from 'node:assert/strict'
import { bild, datei, kasten, oeffnen, pruefen, schritt, seite, zeile } from './browser.mjs'

const P = 'kapitel/bild.tex'
const TEXT = String.raw`\section{Aufbau}
Der Versuch besteht aus einer sehr langen Beschreibung, die in jedem Slot umbricht, weil sie einfach nicht in eine einzige Zeile passt.

\begin{figure}
  \centering
  \begin{tikzpicture}
    \begin{axis}
      \addplot {sin(deg(x))}; % hier steht ein langer Kommentar, damit auch eine eingerückte Zeile sicher umbricht und man das Einrücken sieht
      \draw (0,0) -- (1,\frac{a_{1}}{\sqrt{b^{2}}});
    \end{axis}

  \end{tikzpicture}
  \caption{Ein \textbf{fetter} Titel}
\end{figure}

\subsection{Formeln}
\begin{align}
a &= \frac{1}{2} \\
b &= \left( \frac{x^{2}}{y} \right)
\end{align}
Ende.

\section{Auswertung}
	Mit Tabulator eingerückt.
`
const editor = seite.locator('.cm-editor:visible')
const stelle = (text) => editor.locator('.cm-line', { hasText: text }).first()
const stil = (text, was) => stelle(text).evaluate((e, was) => getComputedStyle(e)[was], was)
const striche = async (text) => ((await stil(text, 'backgroundImage')).match(/linear-gradient/g) ?? []).length

/** Kopiert mit der Tastatur und liest mit, was in die Zwischenablage soll. */
const kopieren = async () => {
  await seite.evaluate(() => window.addEventListener('copy', (e) => { window.kopiert = Object.fromEntries([...e.clipboardData.types].map((t) => [t, e.clipboardData.getData(t)])) }, { once: true }))
  await seite.keyboard.press('Control+c')
  return seite.evaluate(() => window.kopiert)
}

await pruefen(async () => {
  await seite.evaluate(([p, t]) => { window.dateien[p] = t }, [P, TEXT])
  await oeffnen()
  await zeile('bild.tex').click()
  await stelle('Der Versuch').waitFor()

  await schritt('Linien verbinden Anfang und Ende, die um den Cursor ist kräftiger', async () => {
    assert.deepEqual(await Promise.all(['Der Versuch', '\\begin{figure}', '\\centering', '\\begin{axis}', '\\draw', '\\caption'].map(striche)), [0, 0, 1, 2, 3, 1])
    await stelle('\\draw').click()
    await editor.locator('.cm-paar').nth(1).waitFor()
    assert.deepEqual(await editor.locator('.cm-paar').allInnerTexts().then((t) => t.join(' ').replace(/\s+/g, ' ')), '\\begin{axis} \\end{axis}')
    assert.match(await stil('\\draw', 'backgroundSize'), /2px 100%/)
    await bild('editor-linien')
    await seite.evaluate(() => { document.documentElement.dataset.thema = 'dunkel' })
    await bild('editor-dunkel')
    await seite.evaluate(() => { document.documentElement.dataset.thema = 'hell' })
  })
  await schritt('Bricht die erste Zeile um, beginnt die Linie neben ihrer Fortsetzung', async () => {
    const vorher = await datei(P)
    await seite.evaluate((p) => window.vonAussen(p, '\\begin{tikzpicture}\n  \\begin{axis}[width=8cm, height=6.8cm, domain=0:1, samples=29, zmin=-1.1, zmax=1.1, grid=major,\n                ztick=1]\n    \\draw;\n  \\end{axis}\n\\end{tikzpicture}\n'), P)
    await stelle('width=8cm').waitFor()
    const maße = await stelle('width=8cm').evaluate((e) => {
      const s = getComputedStyle(e), zeile = parseFloat(s.lineHeight), letzte = s.backgroundSize.split(', ').at(-1)
      return { zeilen: Math.round(e.offsetHeight / zeile), letzte, ort: s.backgroundPosition.split(', ').at(-1) }
    })
    assert(maße.zeilen > 1, 'bricht um')
    assert.match(maße.letzte, /^1px calc\(100% - [\d.]+(px|lh)\)$/)
    assert.match(maße.ort, /100%$/)
    await bild('editor-umbruch')
    await seite.evaluate(([p, t]) => window.vonAussen(p, t), [P, vorher])
    await stelle('Der Versuch').waitFor()
  })
  await schritt('Vor Überschriften ist Platz mit einer Welle, je nach Ebene', async () => {
    const hoehen = await editor.locator('.cm-trennung').evaluateAll((l) => l.map((e) => [e.className.at(-1), e.offsetHeight, getComputedStyle(e).maskImage.includes('svg')]))
    assert.deepEqual(hoehen, [['3', 22, true], ['2', 30, true]], 'nicht vor der ersten Zeile')
    await seite.waitForTimeout(100) // die Zeilennummern ziehen im nächsten Bild nach
    const nummer = await kasten(editor.locator('.cm-lineNumbers .cm-gutterElement').getByText('16', { exact: true }))
    assert(Math.abs(nummer.y - (await kasten(stelle('\\subsection'))).y) < 3, 'Zeilennummer steht neben der Überschrift')
    const vorher = await datei(P)
    await seite.evaluate((p) => window.vonAussen(p, '\\chapter{A}\nText\n\n\\chapter{Kapitel}\nText des Kapitels.\n\n\\section{Abschnitt}\nText des Abschnitts.\n\n\\subsection{Unterabschnitt}\nText.\n\n\\subsubsection{Noch tiefer}\nText.\n'), P)
    await stelle('Noch tiefer').waitFor()
    await seite.evaluate(() => { document.documentElement.dataset.thema = 'dunkel' })
    await bild('editor-kapitel')
    await seite.evaluate(() => { document.documentElement.dataset.thema = 'hell' })
    await seite.evaluate(([p, t]) => window.vonAussen(p, t), [P, vorher])
    await stelle('Der Versuch').waitFor()
  })
  await schritt('Umbrochene Zeilen bleiben eingerückt, der Cursor trifft trotzdem', async () => {
    const rand = await stelle('\\addplot').evaluate((e) => {
      const r = document.createRange(); r.selectNodeContents(e)
      return [...new Set([...r.getClientRects()].filter((k) => k.width > 2).map((k) => Math.round(k.left)))].sort((a, b) => a - b)[0] - e.getBoundingClientRect().left
    })
    const text = await stelle('Der Versuch').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects()[0].left - e.getBoundingClientRect().left })
    assert(Math.abs(rand - text) < 2, `erste Zeile beginnt ganz links: ${rand} ${text}`)
    assert(parseFloat(await stil('\\addplot', 'paddingLeft')) > parseFloat(await stil('Der Versuch', 'paddingLeft')) + 30)
    await stelle('\\addplot').click()
    await seite.keyboard.press('End')
    await seite.keyboard.type('!')
    await seite.waitForFunction((p) => /sieht!\n|Zeile.*!.*\n/.test(window.dateien[p]), P)
    await seite.keyboard.press('Control+z')
    await seite.waitForFunction(([p, t]) => window.dateien[p] === t, [P, TEXT])
  })
  await schritt('Kopiert wird nur der Text, auch wenn etwas eingeklappt ist', async () => {
    await stelle('\\begin{figure}').hover()
    const y = (await kasten(stelle('\\begin{figure}'))).y
    const pfeile = editor.locator('.cm-klappe')
    for (let i = 0; i < await pfeile.count(); i++) if (Math.abs((await kasten(pfeile.nth(i))).y - y) < 8) { await pfeile.nth(i).click({ force: true }); break }
    await editor.locator('.cm-foldPlaceholder').waitFor()
    assert.equal(await stelle('\\centering').count(), 0)
    await bild('editor-eingeklappt')
    await stelle('Der Versuch').click()
    await seite.keyboard.press('Control+a')
    const k = await kopieren()
    assert.deepEqual(Object.keys(k), ['text/plain'])
    assert.equal(k['text/plain'].replace(/\r\n/g, '\n'), TEXT)
    await editor.locator('.cm-foldPlaceholder').click()
    await stelle('\\centering').waitFor()
    assert.equal(await datei(P), TEXT)
  })
  await schritt('Neue Umgebung bekommt beim Tippen ihre Linie', async () => {
    await stelle('Ende.').click()
    await seite.keyboard.press('End')
    await seite.keyboard.press('Enter')
    await seite.keyboard.type('\\[')
    await seite.keyboard.press('Enter')
    await seite.keyboard.type('mitte')
    assert.equal(await striche('mitte'), 0)
    await seite.keyboard.press('Enter')
    await seite.keyboard.type('\\]')
    await seite.waitForTimeout(50)
    assert.equal(await striche('mitte'), 1)
  })
  await schritt('Eingabetaste stellt Argumente untereinander', async () => {
    await seite.keyboard.press('Enter')
    await seite.keyboard.type('\\caption{Eins,')
    await seite.keyboard.press('Enter')
    await seite.keyboard.type('zwei')
    await seite.waitForFunction((p) => /\\caption\{Eins,\n {9}zwei/.test(window.dateien[p]), P)
  })
  await schritt('Tippen bleibt auch bei 300 Seiten flüssig', async () => {
    const ms = await seite.evaluate(async ([p, t]) => { window.dateien['kapitel/gross.tex'] = t.repeat(900); window.vonAussen(p, t); return 0 }, [P, TEXT])
    assert.equal(ms, 0)
    await zeile('gross.tex').click()
    await seite.waitForFunction(() => [...document.querySelectorAll('.cm-editor')].some((e) => e.offsetParent && e.cmTile !== null && e.querySelector('.cm-content')?.getAttribute('aria-label') === 'kapitel/gross.tex'))
    await stelle('Der Versuch').click()
    const dauer = await seite.evaluate(async () => {
      const feld = document.querySelector('.cm-content[aria-label="kapitel/gross.tex"]'), zeiten = []
      feld.focus()
      for (let i = 0; i < 20; i++) {
        const t = performance.now()
        document.execCommand('insertText', false, 'x')
        await new Promise((ok) => requestAnimationFrame(ok))
        zeiten.push(performance.now() - t)
      }
      return zeiten.sort((a, b) => a - b)[10]
    })
    console.log(`    ${dauer.toFixed(0)} ms pro Zeichen`)
    assert(dauer < 250, `${dauer} ms pro Zeichen`)
  })
  await schritt('Eigene Befehle, Quellen und Bilder werden vorgeschlagen', async () => {
    await seite.evaluate(() => { window.vonAussen('kopf.tex', '\\newcommand{\\Betreuer}{Prof. Klug}\n\\newcommand{\\bild}[2]{\\includegraphics{#1}\\caption{#2}}\n') })
    await editor.locator('.cm-content').click()
    const liste = seite.locator('.cm-tooltip-autocomplete'), leeren = async () => { await seite.keyboard.press('Escape'); await seite.keyboard.press('Control+a'); await seite.keyboard.press('Delete') }
    await leeren()
    await seite.keyboard.type('\\Betr')
    await liste.locator('li', { hasText: 'Prof. Klug' }).waitFor()
    await bild('vorschlag-befehl')
    await seite.waitForTimeout(150)
    await seite.keyboard.press('Enter')
    await stelle('\\Betreuer').waitFor()
    await leeren()
    await seite.keyboard.type('\\cite{cars')
    await liste.locator('li', { hasText: 'carslaw1959' }).waitFor()
    await leeren()
    await seite.keyboard.type('\\bild{pro')
    await liste.locator('li', { hasText: 'bilder/profil.pdf' }).waitFor()
    await seite.locator('.cm-completionInfo canvas').waitFor()
    await seite.waitForFunction(() => { const c = document.querySelector('.cm-completionInfo canvas'), b = c?.getBoundingClientRect(); return b && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === c })
    await bild('vorschlag-bild')
    await leeren()
    await seite.keyboard.type('table {daten/')
    await liste.locator('li', { hasText: 'daten/messung.csv' }).waitFor()
    await leeren()
  })
  await schritt('Strg macht Anklickbares zur Hand, der Klick führt zur Festlegung', async () => {
    await seite.keyboard.type('Von \\Betreuer und \\cite{carslaw1959} oder \\textbf{x} ')
    await seite.keyboard.press('Escape')
    const ort = (wort) => seite.evaluate((w) => { const l = [...document.querySelectorAll('.cm-editor .cm-line')].find((e) => e.offsetParent && e.textContent.includes(w)), g = document.createTreeWalker(l, 4); for (let n; (n = g.nextNode());) { const i = n.data.indexOf(w); if (i >= 0) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + w.length); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] } } }, wort)
    const ziel = editor.locator('.cm-ziel')
    await seite.mouse.move(...(await ort('Betreuer')))
    await seite.waitForTimeout(100)
    assert.equal(await ziel.count(), 0)
    await seite.keyboard.down('Control')
    await ziel.waitFor()
    assert.equal(await ziel.innerText(), '\\Betreuer')
    assert.equal(await ziel.evaluate((e) => getComputedStyle(e).cursor), 'pointer')
    await bild('strg-hand')
    await seite.mouse.move(...(await ort('textbf')))
    await ziel.waitFor({ state: 'detached' })
    await seite.mouse.move(...(await ort('carslaw1959')))
    await ziel.waitFor()
    await seite.keyboard.up('Control')
    await ziel.waitFor({ state: 'detached' })
    await seite.keyboard.down('Control')
    await seite.mouse.click(...(await ort('Betreuer')))
    await seite.keyboard.up('Control')
    await editor.locator('.cm-activeLine', { hasText: 'newcommand{\\Betreuer}' }).waitFor()
    await bild('strg-klick')
    await seite.waitForFunction(() => getSelection().toString() === '\\Betreuer')
  })
})
