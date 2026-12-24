# Builds dist\Rustream.exe with the toolchain kept in .toolchain (nothing is installed system-wide).
$root = $PSScriptRoot
$env:RUSTUP_HOME = "$root\.toolchain\rustup"
$env:CARGO_HOME = "$root\.toolchain\cargo"
$env:PATH = "$root\.toolchain\cargo\bin;$root\.toolchain\mingw\bin;$env:PATH"
# Replaces the flags in .cargo\config.toml: same static runtime, plus no local paths (they contain your username) in the exe.
$env:CARGO_ENCODED_RUSTFLAGS = @('-C', 'target-feature=+crt-static', "--remap-path-prefix=$root=rustream") -join [char]0x1f
Push-Location $root
try {
    cargo build --release
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    New-Item -ItemType Directory -Force dist | Out-Null
    # Windows won't overwrite a running exe but will rename it, so the app can stay open during a build.
    Remove-Item dist\Rustream.old.exe -Force -ErrorAction SilentlyContinue
    if (Test-Path dist\Rustream.exe) { Move-Item dist\Rustream.exe dist\Rustream.old.exe -Force -ErrorAction Stop }
    Copy-Item target\x86_64-pc-windows-gnullvm\release\rustream.exe dist\Rustream.exe -ErrorAction Stop
    Remove-Item dist\Rustream.old.exe -Force -ErrorAction SilentlyContinue
    Get-Item dist\Rustream.exe | Select-Object FullName, Length
} finally { Pop-Location }
