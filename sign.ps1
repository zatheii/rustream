# Signing for updates (ECDSA P-256). Used by release.ps1; src\update.rs checks the result.
Add-Type -AssemblyName System.Security
$blob = [Security.Cryptography.CngKeyBlobFormat]

# Makes the key pair the first time. Afterwards both halves must exist and match: a new pair would lock out every installed copy.
function Get-SigningKey($PrivateFile, $PublicFile) {
    $has = (Test-Path $PrivateFile), (Test-Path $PublicFile)
    if (-not $has[0] -and -not $has[1]) {
        $options = New-Object Security.Cryptography.CngKeyCreationParameters
        $options.ExportPolicy = 'AllowPlaintextExport'
        $new = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256, [NullString]::Value, $options)
        New-Item -ItemType Directory -Force (Split-Path $PrivateFile) | Out-Null
        [IO.File]::WriteAllBytes($PrivateFile, [Security.Cryptography.ProtectedData]::Protect($new.Export($blob::EccPrivateBlob), $null, 'CurrentUser'))
        [IO.File]::WriteAllBytes($PublicFile, $new.Export($blob::EccPublicBlob))
    } elseif (-not $has[0]) { throw "The private key is missing: $PrivateFile" }
    elseif (-not $has[1]) { throw "The public key is missing: $PublicFile" }
    $key = [Security.Cryptography.CngKey]::Import([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($PrivateFile), $null, 'CurrentUser'), $blob::EccPrivateBlob)
    if (Compare-Object $key.Export($blob::EccPublicBlob) ([IO.File]::ReadAllBytes($PublicFile)) -SyncWindow 0) { throw 'The private and public key do not belong together.' }
    $key
}

function Write-Signature($Key, $Version, $File) {
    $text = "rustream-update`n$Version`n" + (Get-FileHash $File -Algorithm SHA256).Hash.ToLower()
    $signer = New-Object Security.Cryptography.ECDsaCng $Key
    $signer.HashAlgorithm = [Security.Cryptography.CngAlgorithm]::Sha256
    $bytes = $signer.SignData([Text.Encoding]::ASCII.GetBytes($text))
    [IO.File]::WriteAllText("$File.sig", (($bytes | ForEach-Object { $_.ToString('x2') }) -join ''))
}
