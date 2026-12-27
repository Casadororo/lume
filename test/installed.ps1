# test/installed.ps1 <installer>: what a person gets. Installs, starts the app, delivers with the installed command, waits for the picture
# the app takes of the page, and uninstalls. It changes the account it runs in, so it runs only on the machines of the CI.
param([Parameter(Mandatory)] [string] $installer)
$ErrorActionPreference = "Stop"
if (-not $env:CI) { throw "this installs and uninstalls Lume for real: only in the CI" }
function Until([string] $what, [int] $seconds, [scriptblock] $is) { $end = (Get-Date).AddSeconds($seconds); while ((Get-Date) -lt $end) { if (& $is) { Write-Host "ok: $what"; return }; Start-Sleep -Milliseconds 250 }; throw "never: $what" }
$commands = "$env:LOCALAPPDATA\Microsoft\WindowsApps"
$vault = Join-Path $env:RUNNER_TEMP "vault"; $page = Join-Path $env:RUNNER_TEMP "page"
New-Item -ItemType Directory -Force $vault, $page, "$env:APPDATA\lume" | Out-Null
[IO.File]::WriteAllText("$page\index.html", "<!doctype html><title>x</title><body style='background:#d8432a'><h1>Hello</h1>")
[IO.File]::WriteAllText("$env:APPDATA\lume\pasta.json", (@{ folder = $vault } | ConvertTo-Json -Compress))

$p = Start-Process (Resolve-Path $installer) "/S" -PassThru -Wait; if ($p.ExitCode) { throw "the installer said $($p.ExitCode)" }
$found = { Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue | Where-Object DisplayName -like "Lume*" }
Until "Windows lists it" 30 { [bool](& $found) }
$it = & $found; $uninstall = if ($it.QuietUninstallString -match '^"([^"]+)"') { $Matches[1] } else { throw "no uninstaller" }
$dir = Split-Path $uninstall; $exe = "$dir\Lume.exe"
if (-not (Test-Path $exe)) { throw "there is no $exe" }
foreach ($f in Get-ChildItem app, src -Recurse -File) { $in = "$dir\resources\app\" + (Resolve-Path $f.FullName -Relative); if (-not (Test-Path $in) -or (Get-FileHash $in).Hash -ne (Get-FileHash $f.FullName).Hash) { throw "in the installed app this is missing or another one: $in" } }
if (Test-Path "$env:LOCALAPPDATA\lume-updater") { throw "the copy of the installer stayed" }

Start-Process $exe
Until "the app wrote the command" 60 { (Test-Path "$commands\lume.cmd") -and (Test-Path "$commands\lume.exe") }
$said = & "$commands\lume.cmd" deliver $page --title "Hello" --project ci 2>&1 | Out-String
if ($LASTEXITCODE -or $said -notlike "Delivered: ci/hello, version 1*") { throw "the command said: $said" }
$same = & "$commands\lume.exe" deliver $page --title "Hello" --project ci 2>&1 | Out-String
if ($LASTEXITCODE -or $same -notlike "Nothing changed: ci/hello is still version 1*") { throw "delivered again, the command said: $same" }
$ran = & "$commands\lume.exe" notify "one`ntwo & echo INJECTED %PATH%" --project ci 2>&1 | Out-String
if ($LASTEXITCODE -or $ran -like "*INJECTED*" -or -not (Get-Content "$vault\ci\.avisos.jsonl" -Raw).Contains('"one\ntwo & echo INJECTED %PATH%"')) { throw "the words of a notice were changed: $ran" }
$drawn = "$vault\.lume\capas\ci\hello-1.jpg"; Until "the app drew the page" 90 { Test-Path $drawn }; Start-Sleep 1
Add-Type -AssemblyName System.Drawing; $b = [Drawing.Bitmap]::new($drawn); $c = $b.GetPixel($b.Width / 2, $b.Height - 40); $b.Dispose()
if ([Math]::Abs($c.R - 0xd8) + [Math]::Abs($c.G - 0x43) + [Math]::Abs($c.B - 0x2a) -gt 30) { throw "the picture is not the one of the page: $c" }

Get-Process Lume -ErrorAction SilentlyContinue | Where-Object Path -eq $exe | Stop-Process -Force
Start-Process $uninstall "/S" -Wait
Until "the app is gone" 60 { -not (Test-Path $exe) }
Until "the command is gone" 15 { -not (Get-ChildItem "$commands\*" -Include "lume", "lume.cmd", "lume.exe", "vitrine", "vitrine.cmd" -ErrorAction SilentlyContinue) }
if (& $found) { throw "Windows still lists it" }
if (-not (Test-Path "$vault\ci\hello\v1\index.html")) { throw "the deliveries must stay" }
Write-Host "installed: ok"
