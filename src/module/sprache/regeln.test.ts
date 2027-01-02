import { expect, test } from 'vitest'
import { ebnen, eigeneFunde } from './regeln'
import { inOrdnung, teilungen, zitierteNamen } from './zweitmeinung'
import { stimmt } from './text'

const berichtigt = (s: string) => eigeneFunde(s).reverse().reduce((t, f) => t.slice(0, f.von) + f.neu + t.slice(f.bis), s)

test.each([
  ['Ich glaube das wir morgen messen können.', 'Ich glaube, dass wir morgen messen können.'],
  ['Die Messung zeigt das der Wert steigt.', 'Die Messung zeigt, dass der Wert steigt.'],
  ['Es ist wichtig, das die Probe sauber ist.', 'Es ist wichtig, dass die Probe sauber ist.'],
  ['Das Messgerät, dass wir benutzt haben, ist defekt.', 'Das Messgerät, das wir benutzt haben, ist defekt.'],
  ['Um die Genauigkeit zu erhöhen wurde die Probe gedreht.', 'Um die Genauigkeit zu erhöhen, wurde die Probe gedreht.'],
  ['Um die Güte von $x_1$ zu bestimmen benutzen wir \\cref{eq:a}.', 'Um die Güte von $x_1$ zu bestimmen, benutzen wir \\cref{eq:a}.'],
  ['Es wurde versucht die Abweichung zu verringern.', 'Es wurde versucht, die Abweichung zu verringern.'],
  ['Die Pumpe ist in der Lage bei Kälte zu laufen.', 'Die Pumpe ist in der Lage, bei Kälte zu laufen.'],
  ['Er fragte was gemessen wurde.', 'Er fragte, was gemessen wurde.'],
  ['Anders als die Pumpe, benötigt der Filter keinen Strom.', 'Anders als die Pumpe benötigt der Filter keinen Strom.'],
  ['Sowohl die Kamera, als auch der Laser sind teuer.', 'Sowohl die Kamera als auch der Laser sind teuer.'],
  ['Die Daten wurden ausgewertet, und dargestellt.', 'Die Daten wurden ausgewertet und dargestellt.'],
  ['Die Messungen wurde wiederholt.', 'Die Messungen wurden wiederholt.'],
  ['Die Genauigkeit der Messungen hängen vom Sensor ab.', 'Die Genauigkeit der Messungen hängt vom Sensor ab.'],
  ['Der Aufbau bestehen aus drei Teilen.', 'Der Aufbau besteht aus drei Teilen.'],
  ['Durch den Einsatz von neue Sensoren steigt die Genauigkeit.', 'Durch den Einsatz von neuen Sensoren steigt die Genauigkeit.'],
  ['\\section{Aufgabe}\nzuerst läuft der Heiz-Regle.', '\\section{Aufgabe}\nZuerst läuft der Heiz-Regler.'],
  ['\\subsection*{Aufbau} % neu\n\\label{sec:a}\ndie Kamera misst.', '\\subsection*{Aufbau} % neu\n\\label{sec:a}\nDie Kamera misst.'],
  ['Hier hilft ein Drehzahlregle sehr.', 'Hier hilft ein Drehzahlregler sehr.'],
  ['Das Gerät wurde wieder erwarten beschädigt.', 'Das Gerät wurde wider Erwarten beschädigt.'],
])('findet: %s', (falsch, richtig) => expect(berichtigt(falsch)).toBe(richtig))

test.each([
  'Ich glaube, das ist richtig.', 'Wir sehen das alle so.', 'Auch hier zeigt das die Grenzen auf.', 'Bedeutet das die Messung stimmt?',
  'Das Ergebnis, dass wir zu wenig gemessen haben, ist bekannt.', 'Um die Probe zu drehen, wurde ein Motor benutzt.', 'Die Ergebnisse zeigt Abbildung 3.', 'Die Ergebnisse hat er geprüft.',
  'Die Genauigkeit der Messungen zeigen die Kurven.', 'Die Messungen haben wir wiederholt.', 'Der Gruppe gehören drei Personen an.', 'Das Programm zeigen wir später.',
  'Mit dem Gerät, das wir haben, ist es möglich.', 'Der Plan ist gut, und der Versuch beginnt.', 'Wie in Abschnitt 3 beschrieben, wird gemessen.', 'Das Bild zeigt was.', 'Der Wert liegt bei heute üblichen Größen.',
  'Regle zuerst die Drehzahl.', 'Ich regle und wandle das Signal.', '\\section{Aufbau}\nDie Kamera misst.', '\\textbf{Hinweis} und mehr.', '\\section{Aufbau}\n$x$ ist klein.',
  'Im Modell sind Motor, Getriebe und Rad gekoppelt.', 'Nach Messungen, Rechnungen und Vergleichen ist alles klar.', 'Die Kamera, die wir haben, und der Laser sind teuer.',
])('bleibt still: %s', (s) => expect(eigeneFunde(s)).toEqual([]))

test('Ebnen verschiebt nichts und lässt Formeln aus', () => {
  const t = '\\section{Um zu messen wurde} % Kommentar\nDer \\emph{kleine} Wert $x$ ist\\\\ gut~\\cite{a}.\n\n\\begin{equation}a\\end{equation}'
  expect(ebnen(t)).toHaveLength(t.length)
  expect(ebnen(t)).not.toMatch(/[\\{}$%]|Kommentar|equation/)
  expect(ebnen(t).indexOf('kleine')).toBe(t.indexOf('kleine'))
})

test('Zweite Meinung: Zusammengesetztes gilt, Tippfehler und fehlende Leerzeichen nicht', async () => {
  const kennt = new Set(['Ruhe', 'Phasen', 'Ist', 'Drehzahl', 'Derby', 'Versuch', 'Messung', 'Fehler', 'Regler', 'Hüllkurve'])
  const windows = async (w: string[]) => w.filter((x) => !kennt.has(x))
  expect([...(await inOrdnung(['Ruhephasen', 'Istdrehzahl', 'Derversuch', 'Messungwurde', 'Ruhefasen', 'Hüllkurve', 'Regler-Fehler'], new Set(), windows))])
    .toEqual(['Ruhephasen', 'Istdrehzahl', 'Hüllkurve', 'Regler-Fehler'])
  expect((await inOrdnung(['Hüllkurve'], new Set(), async () => null)).size).toBe(0)
  expect(teilungen('Fehler')).toEqual([])
})

test('Zitierte Namen gelten', () => {
  const n = zitierteNamen(['@article{a, author = {Mustermann, Erika and {Van der Beispiel}, Jo}, title = {Fehlre}}'])
  expect([n.has('Mustermanns'), n.has('Beispiel'), n.has('Fehlre')]).toEqual([true, true, false])
})

test('Dateinamen in eigenen Befehlen und Kopfzeilen sind keine Fehler', () => {
  const t = '\\ihead{Projekt Große Systeme}\\begin{document}\\abbildung{skizze_b1.pdf}{1} skizze', r = 'GERMAN_SPELLER_RULE'
  const a = t.indexOf('skizze'), b = t.lastIndexOf('skizze'), g = t.indexOf('Große')
  expect(stimmt(t, a, a + 6, r, false)).toBe(false)
  expect(stimmt(t, b, b + 6, r, false)).toBe(true)
  expect(stimmt(t, g, g + 5, 'DE_CASE', false)).toBe(false)
})
