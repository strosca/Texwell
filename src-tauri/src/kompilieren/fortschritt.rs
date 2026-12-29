//! Schätzt, wie weit das Kompilieren ist. TeX nennt jede fertige Seite, die Gesamtzahl ist vom letzten Lauf bekannt.
//! Wie viele Durchgänge es werden, weiß vorher niemand. Jeder füllt deshalb 70 % vom Rest des Balkens.

use std::cell::Cell;

const JE_DURCHGANG: f64 = 0.7;

pub struct Balken<'a> {
    /// `None`: läuft, aber wie weit, ist noch nicht bekannt.
    melden: &'a dyn Fn(Option<f64>),
    unten: Cell<f64>,
    begonnen: Cell<bool>,
    seiten: Cell<usize>,
    gezaehlt: Cell<usize>,
    klammer: Cell<bool>,
}

impl<'a> Balken<'a> {
    /// `seiten`: Umfang beim letzten Mal, 0 wenn unbekannt.
    pub fn neu(seiten: usize, melden: &'a dyn Fn(Option<f64>)) -> Self {
        Balken { melden, unten: Cell::new(0.0), begonnen: Cell::new(false), seiten: Cell::new(seiten), gezaehlt: Cell::new(0), klammer: Cell::new(false) }
    }

    /// Ein neuer Durchgang beginnt. Was der vorige gezählt hat, ist der neue Maßstab.
    pub fn durchgang(&self) {
        if self.begonnen.replace(true) {
            self.unten.set(self.unten.get() + (1.0 - self.unten.get()) * JE_DURCHGANG);
            if self.gezaehlt.get() > 0 {
                self.seiten.set(self.gezaehlt.get());
            }
        }
        self.gezaehlt.set(0);
        self.zeigen();
    }

    /// Das Aufnehmen von Diagrammen gibt jedes zusätzlich als eigene Seite aus. Danach zählen wieder nur die echten.
    pub fn zusaetzlich<T>(&self, mehr: usize, tun: impl FnOnce() -> T) -> T {
        let echte = self.seiten.get();
        self.seiten.set(if echte > 0 { echte + mehr } else { 0 });
        self.durchgang();
        let ergebnis = tun();
        let gezaehlt = self.gezaehlt.replace(0).saturating_sub(mehr);
        self.seiten.set(if gezaehlt > 0 { gezaehlt } else { echte });
        ergebnis
    }

    /// Zählt Seiten in der Ausgabe von TeX: „[12“ oder „[1{…/pdftex.map}“.
    pub fn lesen(&self, stueck: &[u8]) {
        let vorher = self.gezaehlt.get();
        for b in stueck {
            if self.klammer.replace(*b == b'[') && b.is_ascii_digit() {
                self.gezaehlt.set(self.gezaehlt.get() + 1);
            }
        }
        if self.gezaehlt.get() != vorher {
            self.zeigen();
        }
    }

    fn zeigen(&self) {
        let (seiten, unten) = (self.seiten.get(), self.unten.get());
        (self.melden)((seiten > 0).then(|| unten + (1.0 - unten) * JE_DURCHGANG * (self.gezaehlt.get() as f64 / seiten as f64).min(1.0)));
    }
}

/// Umfang laut Log: „Output written on main.pdf (69 pages, …“.
pub fn seiten_im(log: &str) -> usize {
    let zahl = || log.rsplit_once("Output written on ")?.1.split_once(" page")?.0.rsplit_once('(')?.1.parse().ok();
    zahl().unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn balken_waechst_nur() {
        let werte = RefCell::new(vec![]);
        let melden = |w| werte.borrow_mut().push(w);
        assert_eq!(seiten_im("x\nOutput written on a (b).pdf (4 pages, 12 bytes)."), 4);
        assert_eq!(seiten_im("nichts"), 0);
        let b = Balken::neu(4, &melden);
        b.zusaetzlich(2, || b.lesen(b"(./a.tex [1{x.map}] ["));
        b.durchgang();
        b.lesen(b"[1] [2");
        b.lesen(b"] [3] [");
        b.lesen(b"4] [5] [6]");
        b.durchgang();
        b.lesen(b"[1]");
        let zahlen: Vec<f64> = werte.borrow().iter().map(|w| w.unwrap()).collect();
        assert!(zahlen.windows(2).all(|p| p[0] <= p[1] + 1e-9), "{zahlen:?}");
        assert!(*zahlen.last().unwrap() < 1.0 && zahlen[0] == 0.0);
        let unbekannt = Balken::neu(0, &melden);
        unbekannt.durchgang();
        assert_eq!(*werte.borrow().last().unwrap(), None);
        unbekannt.lesen(b"[1] [2]");
        unbekannt.durchgang();
        assert!(werte.borrow().last().unwrap().is_some_and(|w| w > 0.6), "Nach dem ersten Durchgang ist der Umfang bekannt");
    }
}
