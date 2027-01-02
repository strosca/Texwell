// Ersetzt den Windows-Teil im Browser durch ein Projekt im Speicher.
// Nur für schnelle Tests der Oberfläche, siehe oberflaeche.mjs.
(() => {
  if (window.__TAURI_INTERNALS__) return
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
  const einst = JSON.parse(sessionStorage.einst ?? 'null') ?? { zuletzt: [P], thema: 'hell', autosave: { art: 'pause', sekunden: 1 }, layouts: {}, projekte: { [P]: { ordner: ['bilder', 'daten', 'kapitel'], claude: true, claudeZugriff: true /* alte Zustimmungen, zählen nicht mehr */ } } }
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
  window.layouts = {}
  window.vorschauen = []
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
      const schlecht = Object.entries(f).find(([, t]) => /\\gibtsnicht|\\begin\{nichts\}/.test(t))
      const zeile = schlecht && schlecht[1].split('\n').findIndex((z) => /\\gibtsnicht|\\begin\{nichts\}/.test(z)) + 1, klein = schlecht?.[1].includes('\\gibtsnicht')
      if (!schlecht || klein) bild = pdf(`Lauf ${window.laeufe.length}`)
      return {
        art: schlecht && !klein ? 'fehler' : 'gut', literatur: '', hinweis: null, pdfTrotzdem: !!schlecht && !klein, dauerMs: 1234,
        log: schlecht && !klein ? `./${schlecht[0]}:${zeile}: LaTeX Error: Environment nichts undefined.\n\nl.${zeile} \\begin{nichts}\n` : schlecht ? `./${schlecht[0]}:${zeile}: Undefined control sequence.\nl.${zeile} \\gibtsnicht\n` : "(./main.tex (./kapitel/03-theorie.tex\n\nLaTeX Warning: Reference `fig:profil' on page 1 undefined on input line 19.\n\n))",
      }
    },
    pdf_lesen: () => bild, pdf_uebernehmen: () => { bild = pdf('mit Fehlern') },
    zum_pdf: ({ zeile, titel }) => { window.gefragt = zeile; window.titelGefragt = titel; return { seite: 2, x: 72, y: 100, breite: 300, hoehe: 20 } },
    zum_text: (a) => { window.geklickt = a; return { pfad: 'kapitel/03-theorie.tex', zeile: 7 } },
    einstellungen_lesen: () => einst, projekt_merken: () => einst, projekt_vergessen: ({ pfad }) => { einst.zuletzt = einst.zuletzt.filter((p) => p !== pfad); return einst }, thema_merken: ({ thema }) => { einst.thema = thema },
    layout_merken: ({ pfad, layout }) => { einst.layouts[pfad] = layout },
    projekt_oeffnen: ({ pfad }) => ({ pfad, name: pfad.split('\\').pop(), beobachtet: true }), projekt_schliessen: () => null, baum_lesen: () => baum(),
    datei_lesen: ({ pfad }) => { if (!(pfad in f)) throw 'Die Datei ist nicht lesbar'; if (f[pfad] === '\0') throw 'Das ist keine Textdatei.'; return { text: f[pfad], stand: stand(pfad), format } },
    datei_roh: ({ pfad }) => { if (!(pfad in f)) throw 'Die Datei ist nicht lesbar'; if (f[pfad].startsWith('\0b64')) return Uint8Array.from(atob(f[pfad].slice(4)), (z) => z.charCodeAt(0)); return pfad.endsWith('.pdf') ? pdf('Bild', Number(/^\0seiten(\d+)/.exec(f[pfad])?.[1] ?? 1)) : new TextEncoder().encode(f[pfad]) },
    pdf_exportieren: ({ ziel }) => { window.exportiert = ziel }, 'plugin:dialog|save': ({ options }) => { window.gefragtNach = options.defaultPath; return 'D:\\Abgabe.' + options.filters[0].extensions[0] }, 'plugin:path|resolve_directory': () => 'C:\\Downloads',
    datei_stand: ({ pfad }) => stand(pfad),
    datei_schreiben: ({ pfad, text, erwartet }) => { if (/^D:/.test(pfad)) { window.exportiert = [pfad, text]; return { art: 'ok', stand: '' } } if (erwartet !== null && stand(pfad) !== erwartet) return { art: 'konflikt', geloescht: !(pfad in f) }; f[pfad] = text; return { art: 'ok', stand: stand(pfad) } },
    datei_anlegen: ({ pfad }) => { if (pfad in f) throw 'Diesen Namen gibt es schon.'; f[pfad] = '' },
    umbenennen: ({ von, nach }) => { for (const p of Object.keys(f)) if (p === von || p.startsWith(von + '/')) { f[nach + p.slice(von.length)] = f[p]; delete f[p] } },
    in_papierkorb: ({ pfad }) => { for (const p of Object.keys(f)) if (p === pfad || p.startsWith(pfad + '/')) delete f[p] },
    entwurf_sichern: ({ pfad, text }) => { entwuerfe[pfad] = text }, entwurf_lesen: ({ pfad }) => entwuerfe[pfad] ?? null, entwurf_loeschen: ({ pfad }) => { delete entwuerfe[pfad] },
    'plugin:event|listen': ({ event, handler }) => { (hoerer[event] ??= []).push(handler); return handler },
  }
  window.anteil = (wert) => melden('kompilieren-anteil', wert)
  Object.assign(befehle, {
    pdf_zerlegen: ({ pfad, seite, rahmen }) => { window.zerlegt = rahmen ? [pfad, seite, rahmen] : [pfad, seite]; return '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100pt" height="50pt" viewBox="0 0 100 50"><defs><symbol overflow="visible" id="g0"><path d="M0 0h5v-7h-5z"/></symbol><clipPath id="c0"><path d="M10 10h20v20h-20z"/></clipPath></defs><g fill="rgb(100%,0%,0%)"><use xlink:href="#g0" x="50" y="40"/><use xlink:href="#g0" x="60" y="40"/></g><g clip-path="url(#c0)"><path d="M0 0h90v45h-90z" fill="teal"/></g></svg>' },
    zeichnung_als_pdf: (a) => { if (a.erwartet !== null && stand(a.pfad) !== a.erwartet) return { art: 'konflikt', geloescht: !(a.pfad in f) }; window.gedruckt = a; if (/^D:/.test(a.pfad)) return { art: 'ok', stand: '' }; f[a.pfad] = (/^\0seiten\d+/.exec(f[a.quelle])?.[0] ?? '\0') + ' ' + a.svg.length; return { art: 'ok', stand: stand(a.pfad) } },
    pdf_beschneiden: (a) => { if (a.erwartet !== null && stand(a.pfad) !== a.erwartet) return { art: 'konflikt', geloescht: !(a.pfad in f) }; window.beschnitten = a; if (/^D:/.test(a.pfad)) return { art: 'ok', stand: '' }; f[a.pfad] = '\0seiten' + (Number(/^\0seiten(\d+)/.exec(f[a.quelle])?.[1] ?? 1) - a.weg.length) + ' ' + JSON.stringify(a.rahmen); return { art: 'ok', stand: stand(a.pfad) } },
    bild_schreiben: (bytes, { headers }) => { const [pfad, erwartet] = [decodeURIComponent(headers.pfad), headers.erwartet && decodeURIComponent(headers.erwartet)]; if (erwartet && stand(pfad) !== erwartet) return { art: 'konflikt', geloescht: false }; f[pfad] = '\0b64' + btoa(String.fromCharCode(...bytes)); return { art: 'ok', stand: stand(pfad) } },
    datei_duplizieren: ({ pfad }) => { const [, ordner, stamm, endung] = /^(.*\/)?([^/]*)(\.[^.]*)$/.exec(pfad); const name = stamm + '-kopie' + endung; f[(ordner ?? '') + name] = f[pfad]; return name },
    claude_fenster_merken: ({ groesse }) => { einst.claudeFenster = groesse },
    formatier_hinweis_merken: ({ an }) => { einst.formatierHinweis = an },
    akzent_merken: ({ akzent }) => { einst.akzent = akzent },
    autosave_merken: ({ werte }) => { einst.autosave = werte }, neues_fenster: () => { window.neueFenster = (window.neueFenster ?? 0) + 1 },
    zoom_merken: ({ zoom }) => { einst.zoom = zoom },
    'plugin:window|is_maximized': () => !!window.gross, 'plugin:window|minimize': () => { window.fensterwunsch = 'minimieren' }, 'plugin:window|close': () => { window.fensterwunsch = 'schliessen' },
    'plugin:window|toggle_maximize': () => { window.gross = !window.gross; for (const h of hoerer['tauri://resize'] ?? []) rueckrufe[h]?.({ event: 'tauri://resize', payload: { width: 1, height: 1 } }) },
    'plugin:webview|set_webview_zoom': ({ value }) => { window.zoom = value },
  })
  // Das Fenster mit dem PDF ist hier ein zweites Browserfenster. Ereignisse gehen direkt hinüber.
  const imPdf = !!window.opener
  let pdfFenster = null
  window.empfangen = melden
  window.pdfBild = () => bild
  Object.assign(befehle, {
    'plugin:event|emit_to': ({ target, event, payload }) => { (target.label === 'pdf' ? pdfFenster : window.opener)?.empfangen?.(event, structuredClone(payload)) },
    pdf_fenster_oeffnen: ({ projekt }) => { (einst.pdfFenster ??= {})[projekt] = { offen: true }; if (window.pdfGesperrt) throw 'Das PDF-Fenster ließ sich nicht öffnen.'; if (!pdfFenster || pdfFenster.closed) pdfFenster = window.open('/?pdf', '_blank', 'width=900,height=800'); window.gezeigt = 0 },
    pdf_fenster_schliessen: ({ projekt, andocken }) => { if (andocken) (einst.pdfFenster ??= {})[projekt] = { offen: false }; pdfFenster?.close(); pdfFenster = null },
    pdf_fenster_zeigen: () => { window.gezeigt++ }, pdf_fenster_merken: () => null,
    'plugin:window|set_focus': () => { window.fensterwunsch = 'vorn' },
  })
  // Schließt der Nutzer das Fenster mit dem PDF, meldet das der Windows-Teil.
  window.pdfFensterZu = () => { pdfFenster.close(); pdfFenster = null; melden('pdf-fenster-zu', P) }
  if (imPdf) befehle.pdf_lesen = () => window.opener.pdfBild()
  window.zwischenstand = (text) => { bild = pdf(text); melden('pdf-zwischenstand', P) }
  // Spielt Claude Code nach: antwortet auf jede Zeile so wie das echte Programm im Modus stream-json.
  let claude = 0
  const claudeSagt = (z) => { const k = claude; rueckrufe[k.id]?.({ index: k.n++, message: JSON.stringify(z) }) }
  const text = (t) => { claudeSagt({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text', text: '' } } }); for (const s of t.match(/[^]{1,9}/g)) claudeSagt({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: s } } }) }
  const satz = (t) => { text(t); claudeSagt({ type: 'assistant', message: { model: 'claude-probe', content: [{ type: 'text', text: t }] } }) }
  const fertig = () => claudeSagt({ type: 'result', subtype: 'success', is_error: false, result: '', session_id: 'sitzung-1' })
  const frage = (name, input, id) => { claudeSagt({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }); claudeSagt({ type: 'control_request', request_id: 'r-' + id, request: { subtype: 'can_use_tool', tool_name: name, input, permission_suggestions: name === 'Edit' ? [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] : [] } }) }
  // Wie in Rust: ohne Zustimmung für dieses Projekt kein Start.
  const claudeErlaubt = (projekt) => { window.claude.versuche++; if (!einst.projekte[projekt]?.claudeKopie) throw 'Claude hat keinen Zugriff auf dieses Projekt.' }
  window.claude = { versuche: 0, starts: [], zeilen: [], beendet: 0, angemeldet: 0 }
  // Die Kopie für Claude. Zensiert wird im Windows-Teil, hier zählt nur der Ablauf.
  const privat = (window.privat = { zettel: JSON.parse(sessionStorage.privat ?? 'null') ?? { begriffe: [], abgelehnt: [], frei: [] }, kopie: null, gestellt: 0, gesetzt: 0, geloescht: 0 })
  Object.assign(befehle, {
    privat_ansehen: () => ({ ...privat.zettel, dateien: Object.keys(f).filter((p) => /\.(pdf|png|jpe?g|svg)$/.test(p)).map((pfad) => ({ pfad, art: pfad.endsWith('pdf') ? 'pdf' : 'bild', groesse: f[pfad].length })) }),
    privat_merken: ({ begriffe, abgelehnt, frei }) => { privat.zettel = { begriffe, abgelehnt, frei }; sessionStorage.privat = JSON.stringify(privat.zettel) },
    privat_stellen: ({ projekt }) => { if (!einst.projekte[projekt]?.claudeKopie) throw 'Claude hat keinen Zugriff auf dieses Projekt.'; if (window.stellenGehtNicht) throw 'Die Kopie für Claude ließ sich nicht schreiben: Die Platte ist voll.'; privat.kopie = { ...f }; privat.basis = { ...f }; privat.gestellt++; return true },
    privat_holen: () => {
      const g = { geschrieben: [], konflikte: [], abgelehnt: [] }
      for (const [p, t] of Object.entries(privat.kopie ?? {})) {
        const basis = privat.basis[p]
        if (t === basis) continue
        privat.basis[p] = t
        if (/\.(pdf|png)$/.test(p)) g.abgelehnt.push(p)
        else if (f[p] === basis) { window.vonAussen(p, t); g.geschrieben.push(p) }
        else if (f[p] !== t) g.konflikte.push({ pfad: p, basis: basis ?? '', meins: f[p] ?? null, claudes: t, stand: stand(p), format })
      }
      return g
    },
    privat_setzen: () => { privat.gesetzt++ },
    privat_loeschen: () => { privat.kopie = null; privat.geloescht++ },
    claude_anmelden: () => { window.claude.angemeldet++ },
  })
  Object.assign(befehle, {
    claude_chat_starten: ({ projekt, ausgabe, fortsetzen }) => { claudeErlaubt(projekt); claude = { id: ausgabe.id, n: 0 }; window.claude.starts.push(fortsetzen) },
    claude_chat_beenden: () => { window.claude.beendet++; claude = 0 },
    claude_chat_senden: ({ zeile }) => {
      const z = JSON.parse(zeile)
      window.claude.zeilen.push(z)
      if (z.request?.subtype === 'initialize') return claudeSagt({ type: 'control_response', response: { subtype: 'success', request_id: 'init', response: { commands: [{ name: 'compact', description: 'Fasst zusammen' }, { name: 'context', description: 'Zeigt den Platz' }], models: [{ value: 'default', displayName: 'Default' }, { value: 'sonnet', displayName: 'Sonnet' }], current_permission_mode: 'default' } } })
      if (z.request?.subtype === 'get_usage') {
        const [f, w] = window.verbrauch ?? [4, 33]
        return claudeSagt({ type: 'control_response', response: f === null ? { subtype: 'error', request_id: z.request_id, error: 'unbekannt' } : { subtype: 'success', request_id: z.request_id, response: { rate_limits: { five_hour: { utilization: f, resets_at: '2026-12-30T05:50:00+00:00' }, seven_day: { utilization: w, resets_at: '2026-12-31T04:00:00+00:00' } } } } })
      }
      if (z.request?.subtype === 'set_permission_mode') return claudeSagt({ type: 'control_response', response: { subtype: 'success', response: { mode: z.request.mode } } })
      if (z.request?.subtype === 'interrupt') { claudeSagt({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } }); return fertig() }
      if (z.type === 'control_response') {
        const { request_id, response } = z.response
        claudeSagt({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: request_id.slice(2), content: response.behavior, is_error: response.behavior !== 'allow' }] } })
        // Ändert wie das echte Claude nur die Kopie.
        if (response.behavior === 'allow') Object.assign(privat.kopie, window.claudeAendert ?? {})
        satz(response.behavior === 'allow' ? 'Erledigt, siehe `kapitel/03-theorie.tex:7`.' : 'Gut, dann nicht.')
        return fertig()
      }
      if (z.type !== 'user') return
      claudeSagt({ type: 'system', subtype: 'init', session_id: 'sitzung-1', permissionMode: 'default' })
      claudeSagt({ type: 'stream_event', event: { type: 'message_start' } })
      const t = z.message.content.map((b) => b.text ?? '').join('')
      if (t.includes('ändere')) return frage('Edit', { file_path: P + '\\kapitel\\03-theorie.tex', old_string: 'eins\nzwei', new_string: 'eins\ndrei' }, 'w' + crypto.randomUUID())
      if (t.includes('frag mich')) return frage('AskUserQuestion', { questions: [{ question: 'Welche Farbe?', options: [{ label: 'Rot' }, { label: 'Blau', description: 'wie der Himmel' }] }] }, 'w2')
      if (t.includes('wer steht')) { const m = (a, b) => `\uE000${a}\uE001${b}\uE002`; satz(`Zwei Personen:\n\n- ${m('PrivatAC', 'Erika Muster')} (Matrikelnummer ${m('PrivatAD', '4711042')})\n- **${m('PrivatAA', 'Prof. Dr. Otto Probe')}**\n\nSiehe \`kapitel/${m('PrivatAE', '03')}-theorie.tex:7\`.`); return fertig() }
      if (t.includes('ausführlich')) { satz('Ein ganzer Absatz.\n\n'.repeat(40)); return fertig() }
      if (t.includes('lange')) return text('Es war einmal ')
      satz('**Fett** und `code`:\n\n```tex\n\\section{Neu}\n```\n\n- eins\n- zwei\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<img src=x onerror="window.boese=1"> [weg](javascript:window.boese=1)')
      fertig()
    },
    arbeitsordner_lesen: () => einst.arbeitsordner ?? 'C:\\Dokumente\\Texwell', arbeitsordner_merken: ({ pfad }) => { einst.arbeitsordner = pfad },
    vorlagen_lesen: () => [{ name: 'Leeres Projekt', beschreibung: 'Nur eine main.tex', eigene: false, angaben: false }, ...(einst.vorlagen ?? []).map((name) => { const angaben = !!window.layouts[name]; return { name, beschreibung: angaben ? 'Aus eigenen Angaben' : 'Aus fertigen Dateien', eigene: true, angaben } })],
    layout_lesen: ({ name }) => ({ angaben: window.layouts[name]?.angaben ?? null, texte: Object.entries(window.layouts[name]?.dateien ?? { 'main.tex': '\\documentclass{article}' }).map(([pfad, text]) => ({ pfad, text })), andere: window.layouts[name]?.beilagen ? Object.keys(window.layouts[name].beilagen.dateien) : [] }),
    layout_quelle_lesen: ({ pfad }) => {
      window.abgeleitet = pfad
      if (pfad.includes('Ohne')) return { angaben: null, texte: [{ pfad: 'notiz.tex', text: 'x' }], andere: [] }
      return { angaben: null, andere: ['bilder/logo.png', 'bilder/messung.png'], texte: [
        { pfad: 'main.tex', text: '\\documentclass{report}\n\\usepackage[ngerman]{babel}\n\\begin{document}\n\\begin{titlepage}\n\\includegraphics{bilder/logo}\\\\\n{\\Large Bachelorarbeit}\\\\\n{\\Huge Geheime Wellen}\\\\\nvorgelegt von\\\\ Erika Geheim\\\\\nMatrikelnummer: 4711042\\\\\nUniversität Musterstadt\n\\end{titlepage}\n% Verzeichnis\n\\tableofcontents\n\\input{kapitel/geheim}\n\\chapter{Geheimer Schluss}\n\\section{Geheimer Rest}\n\\end{document}\n' },
        { pfad: 'kapitel/geheim.tex', text: '\\chapter{Geheime Einleitung}\nGeheimer Text.\n\\includegraphics{bilder/messung}\n\\section{Geheimer Teil}\n\\subsection{Geheime Einzelheit}' }] }
    },
    layout_vorschau: async (a) => { window.vorschauen.push(a); await new Promise((ok) => setTimeout(ok, 60)); const kaputt = /\\gibtsnicht/.test(a.dateien['layout.tex'] ?? ''); return { art: kaputt ? 'fehler' : 'gut', literatur: '', hinweis: null, pdfTrotzdem: false, dauerMs: 5, log: kaputt ? './layout.tex:3: LaTeX Error: Environment nichts undefined.\n\nl.3 x\n' : '' } },
    layout_pdf: () => pdf(`Layout ${window.vorschauen.length} Bachelorarbeit`),
    layout_speichern: ({ name, alt, dateien, angaben, beilagen }) => { if (name !== alt && einst.vorlagen?.includes(name)) throw 'Diesen Namen gibt es schon.'; einst.vorlagen = [...(einst.vorlagen ?? []).filter((v) => v !== alt), name]; window.layouts[name] = { dateien, angaben, beilagen } },
    layout_entwerfen: async (a) => { window.entworfen = a; if (a.wunsch.includes('lange')) return new Promise((ok) => { window.entwurfWeg = () => ok('') }); if (a.wunsch.includes('<<<DATEI')) return a.wunsch.includes('kaputt') ? 'Klar!\n<<<ERSETZEN main.tex\ngibt es nicht\n===\nx\n>>>' : 'HINWEIS: Bachelorarbeit ist jetzt kleiner.\n<<<ERSETZEN main.tex\n{\\Large Bachelorarbeit}\n===\n{\\small Bachelorarbeit}\n>>>'; return 'Bitte:\n' + JSON.stringify({ name: 'Thesis', hinweis: 'Times mit 12 pt.', angaben: { art: 'bericht', schrift: 'times', groesse: 12, quatsch: 1, matrikel: '1' } }) },
    layout_entwerfen_abbrechen: () => window.entwurfWeg?.(),
    projektname_pruefen: ({ name }) => { if (name === 'Schon da') throw 'Diesen Namen gibt es schon.' },
    projekt_aus_dateien: (a) => { window.angelegt = a; return a.arbeitsordner + '\\' + a.name },
    ueberblick_lesen: ({ pfad }) => { if (pfad.includes('Weg')) throw 'Diesen Ordner gibt es nicht mehr, oder er ist gerade nicht erreichbar.'; return { geaendert: Date.now() - 6e4, dateien: 12, groesse: 2621440, texte: befehle.texte_lesen() } },
    ueberblick_pdf: ({ pfad }) => (pfad.includes('Ohne') ? new Uint8Array() : pdf('Projekt')),
    vorlage_speichern: ({ name }) => { if (einst.vorlagen?.includes(name)) throw 'Diesen Namen gibt es schon.'; (einst.vorlagen ??= []).push(name) },
    vorlage_importieren: ({ quelle, name }) => { window.importiert = quelle; (einst.vorlagen ??= []).push(name) },
    vorlage_loeschen: ({ name }) => { einst.vorlagen = einst.vorlagen.filter((v) => v !== name) },
    projekt_anlegen: (a) => { if (a.name === 'Schon da') throw 'Diesen Namen gibt es schon.'; window.angelegt = a; return a.arbeitsordner + '\\' + a.name },
    'plugin:dialog|open': ({ options }) => (options.directory ? 'D:\\Uni ß' : options.filters[0].extensions.includes('docx') ? 'D:\\Hausarbeit ü.docx' : 'D:\\Vorlage ü.zip'),
    word_bereit: () => !!window.pandoc, word_abbrechen: () => { window.wordAb = true },
    word_importieren: async (a) => {
      if (a.name === 'Schon da') throw 'Diesen Namen gibt es schon.'
      window.wordAb = false
      for (const s of [...(window.pandoc ? [] : [['Pandoc wird geladen', 0.4]]), ['Text und Bilder werden übernommen', null]]) { melden('word-stand', s); await new Promise((ok) => setTimeout(ok, 300)) }
      if (window.wordAb) throw 'Abgebrochen.'
      window.pandoc = true; window.word = a
      return { pfad: a.arbeitsordner + '\\' + a.name, hinweise: ['Ein Kommentar ist nicht dabei.'] }
    },
    projekt_importieren: (a) => { if (a.name === 'Schon da') throw 'Diesen Namen gibt es schon.'; window.entpackt = a; return a.arbeitsordner + '\\' + a.name },
    projekt_exportieren: ({ ziel }) => { window.exportiert = ziel }, 'plugin:app|version': () => '0.7.0',
  })
  // Historie im Speicher, mit denselben Regeln wie im Rust-Teil.
  const H = (window.historie = JSON.parse(sessionStorage.historie ?? 'null') ?? { kopf: null, naechste: 1, staende: [] })
  const kopie = () => ({ ...f }), st = (id) => H.staende.find((s) => s.id === id)
  const anders = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter((p) => a[p] !== b[p]).map((pfad) => ({ pfad, art: !(pfad in a) ? 'neu' : !(pfad in b) ? 'weg' : 'geaendert' }))
  const neuerStand = (zwang, name, anlass) => {
    const kopf = st(H.kopf), d = anders(kopf?.dateien ?? {}, f)
    if (!d.length) { if (name) kopf.name = name; else if (kopf && !kopf.name) kopf.anlass ??= anlass; return false }
    if (kopf && !zwang && !name && !d.some((a) => a.art !== 'geaendert')) return false
    H.staende.push({ id: H.naechste, eltern: H.kopf, zeit: Date.now(), name, anlass, dateien: kopie() })
    H.kopf = H.naechste++
    sessionStorage.historie = JSON.stringify(H)
    return true
  }
  const herstellen = (id, nur) => {
    neuerStand(true, null, null)
    const weg = []
    for (const { pfad, art } of anders(f, st(id).dateien)) {
      if (nur && !nur.includes(pfad)) continue
      if (art === 'weg') { weg.push(pfad); delete f[pfad] } else f[pfad] = st(id).dateien[pfad]
    }
    return { weg, geblieben: [] }
  }
  Object.assign(befehle, {
    historie_lesen: () => ({ kopf: H.kopf, jetzt: anders(st(H.kopf)?.dateien ?? {}, f), ausgelassen: window.ausgelassen ?? {}, staende: [...H.staende].reverse().map(({ dateien, ...s }) => ({ ...s, aenderungen: anders(st(s.eltern)?.dateien ?? {}, dateien) })) }),
    historie_sichern: ({ zwang, name, anlass }) => { if (window.sichernGehtNicht) throw 'Die Platte ist voll.'; neuerStand(zwang, name, anlass); return H.kopf },
    historie_benennen: ({ id, name }) => { st(id).name = name },
    historie_vergleich: ({ id, bis }) => anders(st(id).dateien, bis ? st(bis).dateien : f),
    historie_roh: ({ id, pfad }) => new TextEncoder().encode(st(id).dateien[pfad]),
    historie_zurueck: ({ id }) => { const r = herstellen(id); H.kopf = id; return r },
    historie_dateien_zurueck: ({ id, pfade, anlass }) => { const r = herstellen(id, pfade); neuerStand(true, null, anlass); return r },
  })
  // Git im Speicher: `oben` ist GitHub, `basis` der letzte Commit.
  const G = (window.git = { da: true, repository: false, adresse: null, person: true, basis: {}, commits: [], oben: 0, konflikte: null, neuesOben: null, geoeffnet: [] })
  const konfliktText = (m, a) => `eins\n<<<<<<< HEAD\n${m}\n=======\n${a}\n>>>>>>> origin/main\nmitte\n<<<<<<< HEAD\n=======\nneu\n>>>>>>> origin/main\nende\n`
  Object.assign(befehle, {
    git_lesen: () => ({
      git: G.da, repository: G.repository, groesser: null, zweig: 'main', adresse: G.adresse, voraus: G.commits.length - G.oben, zusammenfuehren: !!G.konflikte, person: G.person,
      aenderungen: G.repository ? [...(G.konflikte ?? []).map((pfad) => ({ pfad, art: 'konflikt' })), ...anders(G.basis, f).filter((a) => a.pfad !== 'main.pdf' && !G.konflikte?.includes(a.pfad))] : [],
      commits: G.commits.map((c, i) => ({ id: 'c' + i, eltern: i ? ['c' + (i - 1)] : [], hier: true, ...c, oben: i < G.oben })).reverse(),
      pdf: bild.length ? { pfad: 'main.pdf', neu: G.pdf !== bild, fremd: 'main.pdf' in f && !('main.pdf' in G.basis) } : null,
    }),
    git_einrichten: () => { G.repository = true; f['.gitignore'] ??= '.texwell/\n' },
    git_verbinden: ({ adresse }) => { if (!adresse.startsWith('https://')) throw 'Die Adresse sieht so aus: https://github.com/name/projekt'; G.adresse = adresse },
    git_person: ({ name, mail }) => { G.person = true; G.wer = [name, mail] },
    git_commit: (a) => {
      window.commit = a
      if (a.haupt) { if ('main.pdf' in f && !('main.pdf' in G.basis) && !a.pdfErsetzen) throw 'gibt es schon'; f['main.pdf'] = '\0'; G.basis['main.pdf'] = '\0'; G.pdf = bild }
      for (const p of a.pfade) if (p in f) G.basis[p] = f[p]; else delete G.basis[p]
      G.konflikte = null
      G.commits.push({ titel: a.nachricht, zeit: Date.now() })
    },
    git_push: () => { if (G.neuesOben) throw 'Auf GitHub liegt etwas Neueres. Klick erst auf „Pull“, dann noch einmal auf „Push“.'; G.oben = G.commits.length },
    git_pull: () => {
      if (!G.neuesOben) return 'gleich'
      const neu = G.neuesOben
      G.neuesOben = null
      if (neu.konflikt) { G.vorher = { ...f }; G.konflikte = Object.keys(neu.konflikt); for (const [p, [m, a]] of Object.entries(neu.konflikt)) f[p] = konfliktText(m, a); return 'konflikt' }
      Object.assign(f, neu); Object.assign(G.basis, neu)
      // Dort und hier ging es vom vorletzten Commit aus getrennt weiter.
      const n = G.commits.length
      G.commits.push({ id: 'laptop', titel: 'Vom Laptop', zeit: Date.now(), eltern: ['c' + (n - 2)] }, { titel: 'Zusammengeführt', zeit: Date.now(), eltern: ['c' + (n - 1), 'laptop'] })
      return 'neu'
    },
    git_zuruecknehmen: () => { G.konflikte = null; for (const p of Object.keys(f)) delete f[p]; Object.assign(f, G.vorher) },
    git_fassung: ({ pfad, welche }) => new TextEncoder().encode(welche === 'basis' ? G.basis[pfad] ?? '' : welche),
    git_loesen: ({ pfad, wahl }) => { window.geloest = [pfad, wahl]; G.konflikte = G.konflikte.filter((p) => p !== pfad); if (wahl !== 'text') f[pfad] = wahl },
    git_im_browser: ({ neu }) => { G.geoeffnet.push(neu) },
  })
  // Spielt LTeX+ nach: „Feler“ ist ein Schreibfehler, „dass Haus“ ein Grammatikfehler.
  window.ltex = { da: sessionStorage.ltex !== 'fehlt', starts: 0, beendet: 0, texte: {}, sprachen: [], dauer: 40, konfig: null }
  let ltexId = 0, ltexNr = 0
  const ltexSagt = (n) => rueckrufe[ltexId]?.({ index: ltexNr++, message: JSON.stringify({ jsonrpc: '2.0', ...n }) })
  const ort = (text, i) => { const z = text.slice(0, i).split('\n'); return { line: z.length - 1, character: z.at(-1).length } }
  const ltexPruefen = async ({ uri, version }, text) => {
    window.ltex.texte[uri] = text
    window.ltex.wartet = [uri, text]
    await new Promise((ok) => setTimeout(ok, window.ltex.dauer))
    ltexSagt({ id: 'k' + version, method: 'workspace/configuration', params: { items: [{ section: 'ltex' }] } })
  }
  Object.assign(befehle, {
    sprache_da: () => window.ltex.da,
    sprache_einrichten: async () => { for (const n of [0.3, 0.7]) { melden('sprache-stand', ['Rechtschreibprüfung wird geladen', n]); await new Promise((ok) => setTimeout(ok, 200)) } window.ltex.da = true; sessionStorage.ltex = '' },
    sprache_merken: ({ werte }) => { einst.sprache = werte },
    sprache_starten: ({ ausgabe }) => { ltexId = ausgabe.id; ltexNr = 0; return ++window.ltex.starts },
    sprache_unbekannt: ({ woerter }) => woerter.filter((w) => !/Ruhe|^Phasen$/.test(w)),
    sprache_beenden: () => { window.ltex.beendet++ },
    sprache_senden: ({ zeile }) => {
      const n = JSON.parse(zeile), p = n.params
      if (n.method === 'initialize') ltexSagt({ id: n.id, result: {} })
      if (n.method === 'textDocument/didOpen') void ltexPruefen(p.textDocument, p.textDocument.text)
      // Hier verschweigt das echte LTeX+ Funde am zuletzt geänderten Wort. Texwell soll das nicht benutzen.
      if (n.method === 'textDocument/didChange') throw 'didChange'
      if (!n.method) {
        if (window.ltex.stirbt) { window.ltex.stirbt = false; return ltexSagt({ method: 'texwell/ende' }) }
        window.ltex.konfig = n.result[0]
        window.ltex.sprachen.push(n.result[0].language)
        const [uri, text] = window.ltex.wartet
        const funde = [[/Feler/g, 'GERMAN_SPELLER_RULE', 'Möglicher Tippfehler gefunden.'], [/dass Haus/g, 'DAS_DASS', 'Meinten Sie das Relativpronomen?'], [/wobei/g, 'UPPERCASE_SENTENCE_START', 'Satz beginnt klein.']]
        ltexSagt({ method: 'textDocument/publishDiagnostics', params: { uri, diagnostics: funde.flatMap(([m, code, message]) => [...text.matchAll(m)].map((t) => ({ range: { start: ort(text, t.index), end: ort(text, t.index + t[0].length) }, severity: 3, code, message }))) } })
      }
      if (n.method === 'textDocument/codeAction') {
        const d = p.context.diagnostics[0]
        const neu = d.code === 'DAS_DASS' ? ['das Haus'] : ['Fehler', 'Feier']
        ltexSagt({ id: n.id, result: neu.map((newText) => ({ kind: 'quickfix.ltex.acceptSuggestions', edit: { documentChanges: [{ edits: [{ range: d.range, newText }] }] } })) })
      }
    },
  })
  let nr = 0
  window.vonAussen = (pfad, text) => { if (text === null) delete f[pfad]; else f[pfad] = text; merken(); hoerer['projekt-geaendert'].forEach((h) => rueckrufe[h]({ event: 'projekt-geaendert', payload: P })) }
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: imPdf ? 'pdf' : 'main' }, currentWebview: { label: imPdf ? 'pdf' : 'main', windowLabel: imPdf ? 'pdf' : 'main' } },
    transformCallback: (f) => { rueckrufe[++nr] = f; return nr }, unregisterCallback() {},
    invoke: async (name, a, wie) => { const e = await befehle[name]?.(a ?? {}, wie); merken(); return e === undefined ? null : structuredClone(e) },
  }
})()
