//! Programme ohne Fenster starten, Ausgabe zeilenweise lesen und samt allen Kindern beenden.
//! latexmk startet Perl, TeX und Biber. Nur ein Job-Objekt von Windows erwischt sie alle.

use std::{
    io::{self, BufRead, BufReader},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

#[cfg(windows)]
pub mod job {
    use std::{io, os::windows::io::AsRawHandle, process::Child};
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        System::JobObjects::*,
    };

    pub struct Job(HANDLE);
    // Ein Job-Handle darf aus jedem Thread benutzt werden.
    unsafe impl Send for Job {}
    // Windows erlaubt das Beenden aus jedem Thread.
    unsafe impl Sync for Job {}

    impl Job {
        /// `mitreissen`: Endet Texwell, enden auch die Kinder.
        pub fn neu(kind: &Child, mitreissen: bool) -> io::Result<Self> {
            unsafe {
                let job = Job(CreateJobObjectW(std::ptr::null(), std::ptr::null()));
                if job.0.is_null() {
                    return Err(io::Error::last_os_error());
                }
                if mitreissen {
                    let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                    let groesse = size_of_val(&info) as u32;
                    if SetInformationJobObject(job.0, JobObjectExtendedLimitInformation, (&raw const info).cast(), groesse) == 0 {
                        return Err(io::Error::last_os_error());
                    }
                }
                if AssignProcessToJobObject(job.0, kind.as_raw_handle()) == 0 {
                    return Err(io::Error::last_os_error());
                }
                Ok(job)
            }
        }

        pub fn beenden(&self) {
            unsafe { TerminateJobObject(self.0, 1) };
        }
    }

    impl Drop for Job {
        fn drop(&mut self) {
            unsafe { CloseHandle(self.0) };
        }
    }
}

#[cfg(not(windows))]
pub mod job {
    pub struct Job;
    impl Job {
        pub fn neu(_: &std::process::Child, _: bool) -> std::io::Result<Self> {
            Ok(Job)
        }
        pub fn beenden(&self) {}
    }
}

#[derive(Default)]
struct Innen {
    ab: bool,
    schonen: bool,
    job: Option<job::Job>,
}

/// Damit bricht ein neuer Lauf den alten ab.
#[derive(Default, Clone)]
pub struct Abbruch(Arc<Mutex<Innen>>);

impl Abbruch {
    pub fn abbrechen(&self) {
        let mut i = self.0.lock().unwrap();
        i.ab = true;
        if let Some(job) = &i.job {
            job.beenden();
        }
    }

    /// Ein neuer Lauf übernimmt. Was gerade geschont wird, darf noch zu Ende laufen.
    pub fn ueberholen(&self) {
        let mut i = self.0.lock().unwrap();
        i.ab = true;
        if !i.schonen && let Some(job) = &i.job {
            job.beenden();
        }
    }

    /// Das erste Zeichnen vieler Diagramme dauert lange und nützt auch dem nächsten Lauf.
    pub fn schonen(&self, an: bool) {
        self.0.lock().unwrap().schonen = an;
    }

    pub fn ist_ab(&self) -> bool {
        self.0.lock().unwrap().ab
    }

    /// Ordnet den Prozess zu. Kam der Abbruch schon vorher, endet er sofort.
    fn zuordnen(&self, kind: &Child) -> io::Result<()> {
        let job = job::Job::neu(kind, true)?;
        let mut i = self.0.lock().unwrap();
        if i.ab && !i.schonen {
            job.beenden();
        }
        i.job = Some(job);
        Ok(())
    }
}

pub struct Ende {
    pub ok: bool,
    pub ausgabe: String,
    pub zeit_um: bool,
}

pub fn ohne_fenster(befehl: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        befehl.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    #[cfg(not(windows))]
    let _ = befehl;
}

/// Führt ein Programm aus. Mit `abbruch` lässt es sich beenden. Ohne läuft es zu Ende,
/// auch wenn Texwell schließt: Eine halbe Paketinstallation würde TeX Live beschädigen.
pub fn ausfuehren(befehl: &mut Command, abbruch: Option<&Abbruch>, hoechstens: Duration, zeile: impl FnMut(&str)) -> io::Result<Ende> {
    ausfuehren_mit(befehl, abbruch, hoechstens, zeile, |_| {})
}

/// `stueck` bekommt die Ausgabe sofort, auch mitten in der Zeile. TeX schreibt Seitenzahlen ohne Umbruch.
pub fn ausfuehren_mit(befehl: &mut Command, abbruch: Option<&Abbruch>, hoechstens: Duration, mut zeile: impl FnMut(&str), mut stueck: impl FnMut(&[u8])) -> io::Result<Ende> {
    let (leser, schreiber) = io::pipe()?;
    befehl.stdin(Stdio::null()).stdout(schreiber.try_clone()?).stderr(schreiber);
    ohne_fenster(befehl);
    let mut kind = befehl.spawn()?;
    // Der Befehl hält sonst das Schreibende offen, und das Lesen endet nie.
    befehl.stdout(Stdio::null()).stderr(Stdio::null());

    let eigener = Abbruch::default();
    let wache = match abbruch {
        Some(a) => a.zuordnen(&kind).map(|_| a.clone()),
        None => job::Job::neu(&kind, false).map(|job| {
            eigener.0.lock().unwrap().job = Some(job);
            eigener.clone()
        }),
    };
    let wache = match wache {
        Ok(w) => w,
        Err(e) => {
            let _ = kind.kill();
            let _ = kind.wait();
            return Err(e);
        }
    };
    let (fertig, warten) = mpsc::channel::<()>();
    let uhr = {
        let wache = wache.clone();
        std::thread::spawn(move || {
            let um = matches!(warten.recv_timeout(hoechstens), Err(mpsc::RecvTimeoutError::Timeout));
            if um && let Some(job) = &wache.0.lock().unwrap().job {
                job.beenden();
            }
            um
        })
    };

    let mut ausgabe = String::new();
    let mut leser = BufReader::new(leser);
    let mut roh = Vec::new();
    let mut abgeben = |roh: &[u8]| {
        let text = String::from_utf8_lossy(roh);
        zeile(text.trim_end());
        ausgabe.push_str(&text);
    };
    loop {
        let neu = leser.fill_buf()?;
        if neu.is_empty() {
            break;
        }
        stueck(neu);
        for teil in neu.split_inclusive(|b| *b == b'\n') {
            roh.extend_from_slice(teil);
            if teil.ends_with(b"\n") {
                abgeben(&roh);
                roh.clear();
            }
        }
        let n = neu.len();
        leser.consume(n);
    }
    if !roh.is_empty() {
        abgeben(&roh);
    }
    let status = kind.wait()?;
    drop(fertig);
    let zeit_um = uhr.join().unwrap_or(false);
    wache.0.lock().unwrap().job = None;
    Ok(Ende { ok: status.success(), ausgabe, zeit_um })
}
