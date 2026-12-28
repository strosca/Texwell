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
    'bilder/profil.pdf': '\0', 'literatur.bib': '', 'main.tex': '\\documentclass{article}\n\\begin{document}\n\\input{kapitel/03-theorie}\n\\end{document}\n',
  })
  const einst = JSON.parse(sessionStorage.einst ?? 'null') ?? { zuletzt: [P], thema: 'hell', layouts: {} }
  const merken = () => { sessionStorage.dateien = JSON.stringify(f); sessionStorage.einst = JSON.stringify(einst) }
  const entwuerfe = (window.entwuerfe = {}), format = { crlf: false, bom: false }, rueckrufe = {}, hoerer = {}
  const stand = (p) => (p in f ? 's' + f[p] : null)
  const baum = (vor = '') => {
    const namen = [...new Set(Object.keys(f).filter((p) => p.startsWith(vor)).map((p) => p.slice(vor.length).split('/')[0]))]
    return namen.map((name) => ({ name, pfad: vor + name, kinder: vor + name in f ? null : baum(vor + name + '/') })).sort((a, b) => !a.kinder - !b.kinder || a.name.localeCompare(b.name))
  }
  const befehle = {
    einstellungen_lesen: () => einst, projekt_merken: () => einst, thema_merken: ({ thema }) => { einst.thema = thema },
    layout_merken: ({ pfad, layout }) => { einst.layouts[pfad] = layout },
    projekt_oeffnen: ({ pfad }) => ({ pfad, name: 'Masterarbeit', beobachtet: true }), projekt_schliessen: () => null, baum_lesen: () => baum(),
    datei_lesen: ({ pfad }) => { if (!(pfad in f)) throw 'Die Datei ist nicht lesbar'; if (f[pfad] === '\0') throw 'Das ist keine Textdatei.'; return { text: f[pfad], stand: stand(pfad), format } },
    datei_stand: ({ pfad }) => stand(pfad),
    datei_schreiben: ({ pfad, text, erwartet }) => { if (erwartet !== null && stand(pfad) !== erwartet) return { art: 'konflikt', geloescht: !(pfad in f) }; f[pfad] = text; return { art: 'ok', stand: stand(pfad) } },
    datei_anlegen: ({ pfad }) => { if (pfad in f) throw 'Diesen Namen gibt es schon.'; f[pfad] = '' },
    umbenennen: ({ von, nach }) => { for (const p of Object.keys(f)) if (p === von || p.startsWith(von + '/')) { f[nach + p.slice(von.length)] = f[p]; delete f[p] } },
    in_papierkorb: ({ pfad }) => { for (const p of Object.keys(f)) if (p === pfad || p.startsWith(pfad + '/')) delete f[p] },
    entwurf_sichern: ({ pfad, text }) => { entwuerfe[pfad] = text }, entwurf_lesen: ({ pfad }) => entwuerfe[pfad] ?? null, entwurf_loeschen: ({ pfad }) => { delete entwuerfe[pfad] },
    'plugin:event|listen': ({ event, handler }) => { (hoerer[event] ??= []).push(handler); return handler },
  }
  let nr = 0
  window.vonAussen = (pfad, text) => { if (text === null) delete f[pfad]; else f[pfad] = text; merken(); hoerer['projekt-geaendert'].forEach((h) => rueckrufe[h]({ event: 'projekt-geaendert', payload: P })) }
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback: (f) => { rueckrufe[++nr] = f; return nr }, unregisterCallback() {},
    invoke: async (name, a) => { const e = befehle[name]?.(a ?? {}); merken(); return e === undefined ? null : structuredClone(e) },
  }
})()
