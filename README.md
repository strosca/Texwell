# Texwell

Lokale Windows-App zum Schreiben von LaTeX. In Entwicklung, siehe [Anforderungen](docs/ANFORDERUNGEN.md) und [Testliste](docs/TESTLISTE.md).

## Installieren

Der Installer entsteht auf dem eigenen PC mit `npm run tauri build` und liegt danach unter `src-tauri\target\release\bundle\nsis`. Er läuft auf Windows 10 und 11 mit 64 Bit, Administratorrechte sind nicht nötig. Unter Releases liegt nur ein älterer Stand.

Der Installer ist nicht signiert, deshalb warnt Windows: „Weitere Informationen“, dann „Trotzdem ausführen“. LaTeX richtet Texwell beim ersten Projekt auf Wunsch selbst ein.

## In VS Code weiterbauen

Einmalig in PowerShell einrichten:

```powershell
winget install Git.Git OpenJS.NodeJS.LTS Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Danach PowerShell neu öffnen:

```powershell
git clone https://github.com/strosca/Texwell.git
cd Texwell
npm install
code .
```

Im Terminal von VS Code startet `npm run tauri dev` die App. Der erste Start dauert einige Minuten, weil Rust alles übersetzt. Änderungen in `src/` erscheinen danach sofort.

`claude` im selben Terminal startet Claude Code. Es liest `CLAUDE.md` von selbst und kennt damit Aufbau, Regeln und über [docs/WEITER.md](docs/WEITER.md) den nächsten Schritt. Zum Loslegen reicht: „Lies docs/WEITER.md und mach weiter.“
