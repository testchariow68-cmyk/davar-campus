<#
  Creation du proprietaire DAVAR sur la base de PRODUCTION.

  Ce lanceur lit les valeurs deja presentes dans .env.local sans les afficher,
  verifie que la cible n est pas staging, puis lance create-admin.mjs.
  Le mot de passe reste saisi masque directement par create-admin.mjs.

  Usage :
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-production-admin.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env.local'

function Lire-Valeur([string]$Nom) {
    if (-not (Test-Path $envFile)) { return '' }
    foreach ($ligne in Get-Content -LiteralPath $envFile) {
        $propre = $ligne.Trim()
        if ($propre -eq '' -or $propre.StartsWith('#')) { continue }
        $egal = $propre.IndexOf('=')
        if ($egal -le 0 -or $propre.Substring(0, $egal).Trim() -ne $Nom) { continue }
        $valeur = $propre.Substring($egal + 1).Trim()
        if (($valeur.StartsWith('"') -and $valeur.EndsWith('"')) -or
            ($valeur.StartsWith("'") -and $valeur.EndsWith("'"))) {
            $valeur = $valeur.Substring(1, $valeur.Length - 2)
        }
        return $valeur
    }
    return ''
}

$url = Lire-Valeur 'TURSO_DATABASE_URL'
$jeton = Lire-Valeur 'TURSO_AUTH_TOKEN'
$poivre = Lire-Valeur 'AUTH_VERIFIER_PEPPER'
$iterations = Lire-Valeur 'AUTH_VERIFIER_ITERATIONS'

if ($url -eq '' -or $jeton -eq '' -or $poivre -eq '') {
    Write-Host ''
    Write-Host 'ARRET : TURSO_DATABASE_URL, TURSO_AUTH_TOKEN ou AUTH_VERIFIER_PEPPER manque dans .env.local.' -ForegroundColor Red
    exit 1
}

try {
    $uri = [System.Uri]$url
} catch {
    Write-Host 'ARRET : TURSO_DATABASE_URL est illisible.' -ForegroundColor Red
    exit 1
}

if (($uri.Scheme -ne 'libsql' -and $uri.Scheme -ne 'https') -or
    -not $uri.Host.EndsWith('.turso.io') -or
    $uri.Host -match '(?i)staging') {
    Write-Host 'ARRET : la cible ne ressemble pas a une base Turso de PRODUCTION.' -ForegroundColor Red
    exit 1
}

$env:APP_ENV = 'production'
$env:DAVAR_OPS_TARGET = 'production'
$env:TURSO_DATABASE_URL = $url
$env:TURSO_AUTH_TOKEN = $jeton
$env:TURSO_EXPECTED_HOST = $uri.Host
$env:AUTH_VERIFIER_PEPPER = $poivre
if ($iterations -ne '') { $env:AUTH_VERIFIER_ITERATIONS = $iterations }

Push-Location $root
try {
    & node '--experimental-strip-types' 'scripts/create-admin.mjs'
    $code = $LASTEXITCODE
} finally {
    Pop-Location
    Remove-Item Env:APP_ENV -ErrorAction SilentlyContinue
    Remove-Item Env:DAVAR_OPS_TARGET -ErrorAction SilentlyContinue
    Remove-Item Env:TURSO_DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:TURSO_AUTH_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:TURSO_EXPECTED_HOST -ErrorAction SilentlyContinue
    Remove-Item Env:AUTH_VERIFIER_PEPPER -ErrorAction SilentlyContinue
    Remove-Item Env:AUTH_VERIFIER_ITERATIONS -ErrorAction SilentlyContinue
}
exit $code
