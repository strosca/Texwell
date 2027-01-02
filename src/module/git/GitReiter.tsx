// Links Push, Pull, Commit und darunter die Änderungen, rechts der Graph der Commits, nach einem Klick auf eine Datei ihre Änderung.
import { useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust, type GitAenderung, type GitUebersicht } from '../../gemeinsam/rust'
import { Teiler } from '../../gemeinsam/Teiler'
import { Symbol } from '../../gemeinsam/Symbol'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { Vergleich } from '../historie/Vergleich'
import { useProjekt } from '../projekt/projekt'
import { Commits } from './Commits'
import { adresseAendern, commit, einrichten, imBrowser, laden, pull, push, useGit, verbinden, zuruecknehmen } from './git'
import { Konflikt } from './Konflikt'

const ART = { neu: 'neu', geaendert: 'geändert', weg: 'gelöscht', konflikt: 'Konflikt' }

function Verbinden() {
  const [adresse, setAdresse] = useState('')
  const [fehler, setFehler] = useState('')
  return (
    <form className="verbinden" onSubmit={(e) => { e.preventDefault(); void verbinden(adresse).catch((f) => setFehler(String(f))) }}>
      <b>Mit GitHub verbinden</b>
      <small>Leg auf GitHub ein leeres Repository an, am besten „Private“ und ohne README. Füg dann hier seine Adresse ein.</small>
      <button type="button" className="knopf zweit" onClick={() => imBrowser(true)}>Auf GitHub anlegen</button>
      <input value={adresse} aria-label="Adresse auf GitHub" placeholder="https://github.com/name/arbeit" spellCheck={false} onChange={(e) => { setAdresse(e.target.value); setFehler('') }} />
      {fehler && <small className="schlecht" role="alert">{fehler}</small>}
      <button className="knopf zweit" disabled={!adresse.trim()}>Verbinden</button>
    </form>
  )
}

function Oben({ u, laeuft }: { u: GitUebersicht; laeuft: string }) {
  if (!u.adresse) return <Verbinden />
  return (
    <>
      <div className="fern">
        <button className="knopf zweit" disabled={!!laeuft || u.zusammenfuehren} title="Holt Neues von GitHub. Vorher sichert Texwell den jetzigen Stand in der Historie." onClick={pull}><Symbol name="laden" />Pull</button>
        <button className="knopf zweit" disabled={!!laeuft || u.zusammenfuehren || !u.voraus} title="Lädt deine Commits auf GitHub hoch" onClick={push}><Symbol name="senden" />Push{u.voraus > 0 && ` (${u.voraus})`}</button>
      </div>
      <small className="wo">
        <button title="Im Browser öffnen" onClick={() => imBrowser(false)}>{u.adresse.replace(/^https:\/\//, '').replace(/\.git$/, '')}</button>
        <button onClick={adresseAendern}>Ändern</button>
      </small>
      {u.groesser && <small className="hinweis">Das Projekt ist Teil eines größeren Repositorys: {u.groesser}. Commits enthalten nur Dateien dieses Projekts, Push und Pull gelten für alles.</small>}
    </>
  )
}

function Auswahl({ u, aktiv }: { u: GitUebersicht; aktiv?: GitAenderung }) {
  const { ab, mitPdf } = useGit()
  const alle = u.aenderungen.every((a) => !ab.includes(a.pfad))
  const setAb = (ab: string[]) => useGit.setState({ ab })
  return (
    <div className="auswahl">
      {!u.zusammenfuehren && u.aenderungen.length > 1 && (
        <label className="alle"><input type="checkbox" checked={alle} onChange={() => setAb(alle ? u.aenderungen.map((a) => a.pfad) : [])} />Alle</label>
      )}
      {u.aenderungen.map((a) => (
        <div key={a.pfad} className="posten">
          {!u.zusammenfuehren && <input type="checkbox" aria-label={`${a.pfad} mitnehmen`} checked={!ab.includes(a.pfad)} onChange={() => setAb(ab.includes(a.pfad) ? ab.filter((p) => p !== a.pfad) : [...ab, a.pfad])} />}
          <button className={`zeile ${a === aktiv ? 'aktiv' : ''}`} title={a.pfad} aria-pressed={a === aktiv} onClick={() => useGit.setState({ gewaehlt: a === aktiv ? '' : a.pfad })}><span>{a.pfad}</span><small className={a.art}>{ART[a.art]}</small></button>
        </div>
      ))}
      {u.pdf && (u.pdf.neu || u.aenderungen.length > 0) && (
        <label className="posten pdf" title="Texwell legt das fertige PDF neben die Hauptdatei und nimmt es mit in den Commit."><input type="checkbox" checked={mitPdf} onChange={() => useGit.setState({ mitPdf: !mitPdf })} /><span>{u.pdf.pfad}</span><small>aktuelles PDF</small></label>
      )}
      {!u.aenderungen.length && !u.pdf?.neu && <p className="nichts">{u.commits.length ? 'Seit dem letzten Commit hat sich nichts geändert.' : 'Es gibt noch keine Dateien.'}</p>}
    </div>
  )
}

/** Vergleich mit dem letzten Commit. */
function Geaendert({ a, frisch }: { a: GitAenderung; frisch: unknown }) {
  const [paar, setPaar] = useState<{ alt: Uint8Array | null; neu: Uint8Array | null } | null>(null)
  useEffect(() => {
    let weg = false
    const projekt = useProjekt.getState().projekt!.pfad
    Promise.all([a.art === 'neu' ? null : rust.gitFassung(projekt, a.pfad, 'basis'), a.art === 'weg' ? null : rust.dateiRoh(projekt, a.pfad)])
      .then(([alt, neu]) => weg || setPaar({ alt, neu }), (e) => weg || melden(e))
    return () => { weg = true }
  }, [a.pfad, a.art, frisch])
  return paar && <Vergleich pfad={a.pfad} alt={{ titel: 'Letzter Commit', inhalt: paar.alt }} neu={{ titel: 'Jetzt', inhalt: paar.neu }} />
}

export function GitReiter() {
  const { u, fehler, laeuft, ab, mitPdf, nachricht, gewaehlt } = useGit()
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  useEffect(() => { void allesSichern().then(laden) }, [])
  if (!u) return <div className="leer"><p>{fehler || 'Git wird gelesen'}</p></div>
  if (!u.git) return <div className="leer"><p>Git ist auf diesem PC nicht installiert. Du bekommst es auf git-scm.com. Starte Texwell danach neu.</p></div>
  if (!u.repository) return (
    <div className="leer">
      <p>Mit Git hältst du fest, was du geändert hast, und kannst das Projekt auf GitHub ablegen. Texwell lädt nie von selbst etwas hoch.</p>
      <button className="knopf haupt" disabled={!!laeuft} onClick={einrichten}>Git einrichten</button>
      {fehler && <p className="schlecht" role="alert">{fehler}</p>}
    </div>
  )
  const datei = u.aenderungen.find((a) => a.pfad === gewaehlt) ?? u.aenderungen.find((a) => a.art === 'konflikt')
  const offen = u.aenderungen.filter((a) => a.art === 'konflikt').length
  const etwas = u.zusammenfuehren || u.aenderungen.some((a) => !ab.includes(a.pfad)) || (mitPdf && !!u.pdf?.neu)
  const kannCommit = !laeuft && !offen && etwas && !!nachricht.trim()
  return (
    <section className="historie git" aria-label="Git">
      <div className="staende">
        <div className="rollend">
          <Oben u={u} laeuft={laeuft} />
          {!u.zweig && <p className="schlecht">Gerade ist kein Zweig gewählt. Push und Pull gehen erst wieder, wenn du in einem anderen Git-Programm einen auswählst.</p>}
          {fehler && <p className="schlecht" role="alert">{fehler}</p>}
          {u.zusammenfuehren && (
            <div className="konflikthinweis">
              <span>{offen ? `${offen} ${offen === 1 ? 'Datei ist' : 'Dateien sind'} hier und auf GitHub verschieden. Wähle rechts, was gelten soll.` : 'Alles geklärt. Mit dem Commit ist der Pull abgeschlossen.'}</span>
              <button className="knopf" disabled={!!laeuft} onClick={zuruecknehmen}>Pull zurücknehmen</button>
            </div>
          )}
          <form className="commit" onSubmit={(e) => { e.preventDefault(); commit() }}>
            <textarea rows={2} aria-label="Nachricht zum Commit" placeholder="Was hast du geändert?" value={nachricht} onChange={(e) => useGit.setState({ nachricht: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); if (kannCommit) commit() } }} />
            <button className="knopf haupt" disabled={!kannCommit} title="Hält die ausgewählten Änderungen fest (Strg+Eingabe)">Commit</button>
          </form>
          <div className="lauf" role="status">{laeuft && <><i />{laeuft}</>}</div>
          <Auswahl u={u} aktiv={datei} />
        </div>
      </div>
      <Teiler spalte="--teilung-links" quer="--teilung-oben" was="Breite der Änderungen" />
      <div className="einzelheiten">
        {!datei && <Commits u={u} />}
        {datei?.art === 'konflikt' && <div className="commitkopf"><h2 className="dateiname">{datei.pfad}</h2></div>}
        {datei && datei.art !== 'konflikt' && (
          <div className="wahlreiter" role="tablist" aria-label="Commits oder Datei">
            <button role="tab" aria-selected={false} onClick={() => useGit.setState({ gewaehlt: '' })}><Symbol name="zweig" />Commits</button>
            <div className="offen" role="tab" aria-selected title={datei.pfad}><span>{datei.pfad.split('/').pop()}</span>
              <button className="zu" title="Schließen" aria-label={`„${datei.pfad}“ schließen`} onClick={() => useGit.setState({ gewaehlt: '' })}><Symbol name="zu" groesse={11} /></button>
            </div>
          </div>
        )}
        {datei && (datei.art === 'konflikt' ? <Konflikt key={datei.pfad} pfad={datei.pfad} /> : <Geaendert key={datei.pfad} a={datei} frisch={gespeichert ?? u} />)}
      </div>
    </section>
  )
}
