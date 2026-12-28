# Risikotest 1: schlankes TeX Live, fehlende Pakete, Umlaute und Leerzeichen im Pfad.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$tl = "$env:ProgramData\Texwell\texlive"
$work = Join-Path $env:RUNNER_TEMP 'tl'
New-Item -ItemType Directory -Force $work | Out-Null
$uhr = [Diagnostics.Stopwatch]::StartNew()

Invoke-WebRequest 'https://mirror.ctan.org/systems/texlive/tlnet/install-tl.zip' -OutFile "$work\install-tl.zip"
Expand-Archive "$work\install-tl.zip" $work
$setup = (Get-ChildItem $work -Directory -Filter 'install-tl-*')[0].FullName
@"
selected_scheme scheme-basic
TEXDIR $($tl -replace '\\','/')
TEXMFLOCAL $($tl -replace '\\','/')/texmf-local
TEXMFSYSCONFIG $($tl -replace '\\','/')/texmf-config
TEXMFSYSVAR $($tl -replace '\\','/')/texmf-var
TEXMFHOME $($tl -replace '\\','/')/texmf-home
instopt_portable 1
instopt_adjustpath 0
tlpdbopt_install_docfiles 0
tlpdbopt_install_srcfiles 0
"@ | Set-Content -Encoding ascii "$work\texwell.profile"
'' | & "$setup\install-tl-windows.bat" -no-gui -profile "$work\texwell.profile"
if ($LASTEXITCODE) { throw "install-tl: $LASTEXITCODE" }

$env:PATH = "$tl\bin\windows;$env:PATH"
& tlmgr.bat install latexmk synctex cm-super biber xetex fontspec babel-german hyphen-german babel-english texlive-pkgassist
if ($LASTEXITCODE) { throw "tlmgr: $LASTEXITCODE" }
# TeX Live legt keinen Starter tlpa.cmd an, deshalb direkt über texlua.
$pkgassist = (Get-ChildItem $tl -Recurse -Filter 'texlive-pkgassist.lua')[0].FullName
$groesse = [math]::Round((Get-ChildItem $tl -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)
$bericht = @("TeX Live: $groesse MB, eingerichtet in $([math]::Round($uhr.Elapsed.TotalMinutes, 1)) min", '', '| Engine | Pakete nachgeladen | PDF | Hilfsdateien im Unterordner | SyncTeX | Sekunden |', '|---|---|---|---|---|---|')

$rc = "$work\texwell.latexmkrc"
@'
$out_dir = '.texwell';
$aux_dir = '.texwell';
'@ | Set-Content -Encoding ascii $rc
$env:LATEXMKRCSYS = $rc

$fehler = 0
$extra = @{ pdflatex = 'siunitx,booktabs'; xelatex = 'enumitem,cleveref'; lualatex = 'mathtools,microtype' }
$modus = @{ pdflatex = '-pdf'; xelatex = '-xelatex'; lualatex = '-lualatex' }
foreach ($engine in 'pdflatex', 'xelatex', 'lualatex') {
  $projekt = Join-Path $env:RUNNER_TEMP "Prüfung Öko\Kapitel ü $engine"
  New-Item -ItemType Directory -Force "$projekt\kapitel" | Out-Null
  $schrift = if ($engine -eq 'pdflatex') { '\usepackage[T1]{fontenc}' } else { '\usepackage{fontspec}' }
  @"
\documentclass{article}
$schrift
\usepackage[ngerman]{babel}
\usepackage{csquotes,$($extra[$engine])}
\usepackage[backend=biber]{biblatex}
\addbibresource{literatur.bib}
\begin{document}
\input{kapitel/einführung}
\printbibliography
\end{document}
"@ | Set-Content -Encoding utf8NoBOM "$projekt\main.tex"
  "Größe und Übung, siehe \cite{muster}. `$E=mc^2`$" | Set-Content -Encoding utf8NoBOM "$projekt\kapitel\einführung.tex"
  '@book{muster, author={Müller, Jörg}, title={Über Öfen}, year={2020}, publisher={Verlag}}' | Set-Content -Encoding utf8NoBOM "$projekt\literatur.bib"

  Push-Location $projekt
  $uhr.Restart()
  Write-Host "::group::$engine"
  $lauf = @($modus[$engine], '-synctex=1', '-interaction=nonstopmode', '-file-line-error', 'main.tex')
  & latexmk.exe @lauf
  $nachgeladen = 'nein'
  if ($LASTEXITCODE) {
    & texlua.exe $pkgassist --engine $engine --tree system --latexmk main.tex
    $nachgeladen = if ($LASTEXITCODE) { "FEHLER $LASTEXITCODE" } else { 'ja' }
    & latexmk.exe @lauf -g
  }
  $code = $LASTEXITCODE
  Write-Host '::endgroup::'
  $pdf = Test-Path '.texwell\main.pdf'
  $sauber = -not (Get-ChildItem -File | Where-Object { $_.Extension -in '.aux', '.log', '.bcf', '.bbl', '.pdf', '.fls' })
  $sync = & synctex.exe view -i "7:1:$projekt\main.tex" -o "$projekt\.texwell\main.pdf"
  $syncOk = ($sync -join "`n") -match 'Page:1'
  $bericht += "| $engine | $nachgeladen | $(if ($pdf -and -not $code) {'ja'} else {"NEIN ($code)"}) | $(if ($sauber) {'ja'} else {'NEIN'}) | $(if ($syncOk) {'ja'} else {'NEIN'}) | $([math]::Round($uhr.Elapsed.TotalSeconds)) |"
  if ($code -or -not $pdf -or -not $sauber -or -not $syncOk) {
    $fehler++
    Get-ChildItem -Recurse -File | ForEach-Object FullName
    if (Test-Path '.texwell\main.log') { Get-Content '.texwell\main.log' -Tail 60 }
    $sync
  }
  Pop-Location
}
$bericht | Tee-Object -FilePath $env:GITHUB_STEP_SUMMARY -Append
exit $fehler
