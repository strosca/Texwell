// Ersetzt den Windows-Teil im Browser durch ein Projekt im Speicher.
// Nur für schnelle Tests der Oberfläche, siehe oberflaeche.mjs.
(() => {
  const P = 'C:\\Prüfung Öko\\Masterarbeit'
  const theorie = String.raw`\section{Grundlagen}
Die Grundlagen folgen \cite{carslaw1959}.

\section{Modell und Annahmen}
\label{sec:modell}

Wir betrachten eine dünne Schicht der Dicke $d$, deren Oberseite periodisch erwärmt wird. Die Temperatur $T(x,t)$ folgt der Wärmeleitungsgleichung~\cite{carslaw1959}:

\begin{equation}
  \frac{\partial T}{\partial t} = a \, \frac{\partial^2 T}{\partial x^2}
  \label{eq:waerme}
\end{equation}

\subsection{Randbedingungen}
Dabei ist $a$ die Temperaturleitfähigkeit.
% TODO: Eindringtiefe mit Kapitel 4 abgleichen

\section{Eindringtiefe}
Die Welle klingt mit der Tiefe ab, siehe Abbildung~\ref{fig:profil}.
`
  const f = (window.dateien = JSON.parse(sessionStorage.dateien ?? 'null') ?? {
    'kapitel/01-einleitung.tex': '\\section{Einleitung}\nText\n', 'kapitel/02-stand.tex': '\\section{Stand}\n', 'kapitel/03-theorie.tex': theorie,
    'bilder/profil.pdf': '\0', 'literatur.bib': '@book{carslaw1959,\n  author = {Carslaw, H. S.},\n  title = {Conduction of Heat in Solids},\n  year = 1959\n}\n', 'bilder/skizze.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><circle cx="50" cy="50" r="40" fill="teal"/><text x="110" y="55">Größe</text></svg>', 'daten/messung.csv': 't;Größe\n1,5;"a;b"\n2;c\n', 'main.tex': '\\documentclass{article}\n\\begin{document}\n\\input{kapitel/03-theorie}\n\\end{document}\n',
  })
  const einst = JSON.parse(sessionStorage.einst ?? 'null') ?? { zuletzt: [P], thema: 'hell', layouts: {}, projekte: {} }
  const merken = () => { sessionStorage.dateien = JSON.stringify(f); sessionStorage.einst = JSON.stringify(einst) }
  const entwuerfe = (window.entwuerfe = {}), format = { crlf: false, bom: false }, rueckrufe = {}, hoerer = {}
  const stand = (p) => (p in f ? 's' + f[p] : null)
  const baum = (vor = '') => {
    const namen = [...new Set(Object.keys(f).filter((p) => p.startsWith(vor)).map((p) => p.slice(vor.length).split('/')[0]))]
    return namen.map((name) => ({ name, pfad: vor + name, kinder: vor + name in f ? null : baum(vor + name + '/') })).sort((a, b) => !a.kinder - !b.kinder || a.name.localeCompare(b.name))
  }
  // Ein kleines, echtes PDF. `text` steht auf jeder Seite.
  const pdf = (text, seiten = 3) => {
    const teile = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${seiten}/Kids[${Array.from({ length: seiten }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
    for (let i = 0; i < seiten; i++) {
      const s = `BT /F 20 Tf 72 720 Td (${text} Seite ${i + 1}) Tj ET`
      teile.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`)
    }
    let aus = '%PDF-1.4\n'
    const orte = teile.map((t, i) => { const o = aus.length; aus += `${i + 1} 0 obj${t}endobj\n`; return o })
    const xref = aus.length
    aus += `xref\n0 ${teile.length + 1}\n0000000000 65535 f \n${orte.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${teile.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`
    return new TextEncoder().encode(aus)
  }
  let bild = new Uint8Array(), abbruch = () => {}
  window.laeufe = []
  window.tex = sessionStorage.tex ?? 'C:\\texlive\\2026'
  window.dauer = 30
  const melden = (name, payload) => (hoerer[name] ?? []).forEach((h) => rueckrufe[h]({ event: name, payload }))
  const befehle = {
    projekt_einstellen: ({ pfad, werte }) => { einst.projekte[pfad] = werte },
    texte_lesen: () => Object.entries(f).filter(([p]) => /\.(tex|bib)$/.test(p)).map(([pfad, text]) => ({ pfad, text })),
    fingerabdruck_lesen: () => JSON.stringify(f),
    tex_ort: () => window.tex || null,
    tex_einrichten: async () => { for (const n of [1, 2]) { melden('kompilieren-stand', `TeX Live wird eingerichtet, Paket ${n} von 2: amsfonts`); await new Promise((ok) => setTimeout(ok, 150)) } window.tex = 'C:\\ProgramData\\Texwell\\texlive' },
    kompilieren_abbrechen: () => abbruch(),
    kompilieren: async ({ auftrag }) => {
      window.laeufe.push(auftrag)
      abbruch()
      const ab = await new Promise((ok) => { abbruch = () => ok(true); setTimeout(() => ok(false), window.dauer) })
      if (ab) return { art: 'abgebrochen', log: '', literatur: '', hinweis: null, pdfTrotzdem: false, dauerMs: 0 }
      const schlecht = Object.entries(f).find(([, t]) => t.includes('\\gibtsnicht'))
      const zeile = schlecht && schlecht[1].split('\n').findIndex((z) => z.includes('\\gibtsnicht')) + 1
      if (!schlecht) bild = pdf(`Lauf ${window.laeufe.length}`)
      return {
        art: schlecht ? 'fehler' : 'gut', literatur: '', hinweis: null, pdfTrotzdem: !!schlecht, dauerMs: 1234,
        log: schlecht ? `./${schlecht[0]}:${zeile}: Undefined control sequence.\nl.${zeile} \\gibtsnicht\n` : "(./main.tex (./kapitel/03-theorie.tex\n\nLaTeX Warning: Reference `fig:profil' on page 1 undefined on input line 19.\n\n))",
      }
    },
    pdf_lesen: () => bild, pdf_uebernehmen: () => { bild = pdf('mit Fehlern') },
    zum_pdf: ({ zeile }) => { window.gefragt = zeile; return { seite: 2, x: 72, y: 100, breite: 300, hoehe: 20 } },
    zum_text: (a) => { window.geklickt = a; return { pfad: 'kapitel/03-theorie.tex', zeile: 7 } },
    einstellungen_lesen: () => einst, projekt_merken: () => einst, thema_merken: ({ thema }) => { einst.thema = thema },
    layout_merken: ({ pfad, layout }) => { einst.layouts[pfad] = layout },
    projekt_oeffnen: ({ pfad }) => ({ pfad, name: 'Masterarbeit', beobachtet: true }), projekt_schliessen: () => null, baum_lesen: () => baum(),
    datei_lesen: ({ pfad }) => { if (!(pfad in f)) throw 'Die Datei ist nicht lesbar'; if (f[pfad] === '\0') throw 'Das ist keine Textdatei.'; return { text: f[pfad], stand: stand(pfad), format } },
    datei_roh: ({ pfad }) => { if (!(pfad in f)) throw 'Die Datei ist nicht lesbar'; return pfad.endsWith('.pdf') ? pdf('Bild', 1) : new TextEncoder().encode(f[pfad]) },
    pdf_exportieren: ({ ziel }) => { window.exportiert = ziel }, 'plugin:dialog|save': ({ options }) => { window.gefragtNach = options.defaultPath; return 'D:\\Abgabe.pdf' }, 'plugin:path|resolve_directory': () => 'C:\\Downloads',
    datei_stand: ({ pfad }) => stand(pfad),
    datei_schreiben: ({ pfad, text, erwartet }) => { if (erwartet !== null && stand(pfad) !== erwartet) return { art: 'konflikt', geloescht: !(pfad in f) }; f[pfad] = text; return { art: 'ok', stand: stand(pfad) } },
    datei_anlegen: ({ pfad }) => { if (pfad in f) throw 'Diesen Namen gibt es schon.'; f[pfad] = '' },
    umbenennen: ({ von, nach }) => { for (const p of Object.keys(f)) if (p === von || p.startsWith(von + '/')) { f[nach + p.slice(von.length)] = f[p]; delete f[p] } },
    in_papierkorb: ({ pfad }) => { for (const p of Object.keys(f)) if (p === pfad || p.startsWith(pfad + '/')) delete f[p] },
    entwurf_sichern: ({ pfad, text }) => { entwuerfe[pfad] = text }, entwurf_lesen: ({ pfad }) => entwuerfe[pfad] ?? null, entwurf_loeschen: ({ pfad }) => { delete entwuerfe[pfad] },
    'plugin:event|listen': ({ event, handler }) => { (hoerer[event] ??= []).push(handler); return handler },
  }
  window.zwischenstand = (text) => { bild = pdf(text); melden('pdf-zwischenstand', P) }
  let nr = 0
  window.vonAussen = (pfad, text) => { if (text === null) delete f[pfad]; else f[pfad] = text; merken(); hoerer['projekt-geaendert'].forEach((h) => rueckrufe[h]({ event: 'projekt-geaendert', payload: P })) }
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback: (f) => { rueckrufe[++nr] = f; return nr }, unregisterCallback() {},
    invoke: async (name, a) => { const e = await befehle[name]?.(a ?? {}); merken(); return e === undefined ? null : structuredClone(e) },
  }
})()
