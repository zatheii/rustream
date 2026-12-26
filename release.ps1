# Makes the files for a GitHub release:  .\release.ps1 0.2.1
# Uploads nothing. The private key stays in %APPDATA%\Rustream-signing, readable only by your Windows account.
param([Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
. "$root\sign.ps1"

$cargo = [IO.File]::ReadAllText("$root\Cargo.toml")
if ($cargo -notmatch '(?m)^repository = "https://github\.com/([\w.-]+/[\w.-]+)"') { throw 'Add  repository = "https://github.com/NAME/REPO"  under [package] in Cargo.toml first.' }
$repo = $Matches[1]
if (-not [IO.File]::ReadAllText("$root\ui\app.js").Contains("['$Version',")) { throw "Add $Version to NEWS in ui\app.js first, so About shows what's new." }
$key = Get-SigningKey "$env:APPDATA\Rustream-signing\update-key.bin" "$root\assets\update-key.pub"

[IO.File]::WriteAllText("$root\Cargo.toml", ($cargo -replace '(?m)^version = "[^"]*"', "version = `"$Version`""))
& "$root\build.ps1" | Out-Null
if ($LASTEXITCODE) { throw 'The build failed.' }

$out = "$root\release\v$Version"
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item "$root\dist\Rustream.exe" "$out\Rustream.exe" -Force
Write-Signature $key $Version "$out\Rustream.exe"
Compress-Archive "$out\Rustream.exe" "$out\Rustream.zip" -Force

"Ready: $out"
"1. Open https://github.com/$repo/releases/new"
"2. Tag and title: v$Version"
"3. Drop in all three files: Rustream.exe, Rustream.exe.sig, Rustream.zip"
"4. Publish release. GitHub then builds the Mac version and adds Rustream-mac.zip by itself, usually within 10 minutes"
