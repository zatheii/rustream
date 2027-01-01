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

if ($cargo -notmatch "(?m)^version = `"$([regex]::Escape($Version))`"") { throw "Set the version in Cargo.toml to $Version first." }

# GitHub builds the exe (.github/workflows/windows.yml), so a release is exactly what is in the repository.
$gh = "$root\.toolchain\gh\bin\gh.exe"
if (git -C $root status --porcelain) { throw 'Commit your changes first.' }
$commit = git -C $root rev-parse HEAD
$run = & $gh run list --repo $repo --workflow windows.yml --commit $commit --status success --json databaseId --jq '.[0].databaseId'
if (-not $run) { throw 'GitHub has no finished Windows build of this commit. Push it to the branch "windows" and wait for the build.' }

$out = "$root\release\v$Version"
if (Test-Path $out) { throw "$out exists already." }
& $gh run download $run --repo $repo --name Rustream-windows --dir $out
if ($LASTEXITCODE) { throw 'The download failed.' }
if ((Get-Item "$out\Rustream.exe").VersionInfo.ProductVersion -ne $Version) { throw 'The downloaded file has another version.' }
Write-Signature $key $Version "$out\Rustream.exe"
Compress-Archive "$out\Rustream.exe" "$out\Rustream.zip" -Force

"Ready: $out"
"1. Open https://github.com/$repo/releases/new"
"2. Tag and title: v$Version"
"3. Drop in all three files: Rustream.exe, Rustream.exe.sig, Rustream.zip"
"4. Publish release. GitHub then builds the Mac version and adds Rustream-mac.zip by itself, usually within 10 minutes"
