[CmdletBinding()]
param(
    [string]$CredentialPath = (Join-Path $HOME ".clasprc.json"),
    [switch]$SkipDispatch
)

$ErrorActionPreference = "Stop"
$Repository = "cahayaselatankreasindo-dev/advertising-business-os"
$EnvironmentName = "csk-appscript-lab"
$Branch = "lab/session-auth-bridge-20261129"
$Helper = Join-Path $PSScriptRoot "prepare-clasp-auth.cjs"

function Stop-WithMessage([string]$Message) {
    Write-Error $Message
    exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Stop-WithMessage "Node.js tidak ditemukan. Install Node.js 22 atau lebih baru." }
$nodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($LASTEXITCODE -ne 0 -or $nodeMajor -lt 22) {
    Stop-WithMessage "Dibutuhkan Node.js 22 atau lebih baru."
}

$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) {
    Stop-WithMessage "GitHub CLI (gh) belum terpasang. Install GitHub CLI dan jalankan gh auth login."
}
if (-not (Test-Path -LiteralPath $CredentialPath -PathType Leaf)) {
    Stop-WithMessage "File .clasprc.json tidak ditemukan di '$CredentialPath'. Berikan path yang benar melalui -CredentialPath."
}

$resolvedPath = (Resolve-Path -LiteralPath $CredentialPath).Path
Write-Host "Memvalidasi struktur file clasp secara lokal (nilai token tidak ditampilkan)..."
& node $Helper --validate-file $resolvedPath
if ($LASTEXITCODE -ne 0) {
    Stop-WithMessage "File yang diberikan bukan kredensial clasp yang valid. Pastikan ini .clasprc.json, bukan .clasp.json."
}

Write-Host "Memeriksa sesi GitHub CLI..."
& gh auth status --hostname github.com
if ($LASTEXITCODE -ne 0) {
    Stop-WithMessage "GitHub CLI belum login atau tidak memiliki akses ke repository. Jalankan gh auth login terlebih dahulu."
}

$credentialJson = [System.IO.File]::ReadAllText($resolvedPath)
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $gh.Source
$psi.Arguments = "secret set CLASPRC_JSON --env $EnvironmentName --repo $Repository"
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.CreateNoWindow = $true

$process = New-Object System.Diagnostics.Process
$process.StartInfo = $psi
if (-not $process.Start()) { Stop-WithMessage "Tidak bisa menjalankan GitHub CLI untuk memperbarui secret." }
$process.StandardInput.Write($credentialJson)
$process.StandardInput.Close()
$process.WaitForExit()
$secretExitCode = $process.ExitCode
$process.Dispose()
$credentialJson = $null

if ($secretExitCode -ne 0) {
    Stop-WithMessage "GitHub CLI gagal memperbarui environment secret CLASPRC_JSON. Periksa izin Actions secrets: write."
}

Write-Host "Environment secret CLASPRC_JSON berhasil diperbarui. Nilai rahasia tidak dicetak."

if (-not $SkipDispatch) {
    Write-Host "Menjalankan deployment khusus LAB..."
    & gh workflow run deploy-apps-script-lab.yml --repo $Repository --ref $Branch --field action=deploy
    if ($LASTEXITCODE -ne 0) {
        Stop-WithMessage "Secret sudah diperbarui, tetapi workflow dispatch gagal. Jalankan workflow LAB secara manual dengan branch yang sama dan action deploy."
    }
    Write-Host "Workflow deploy LAB berhasil dikirim. Pantau tab Actions; jangan jalankan workflow Production."
} else {
    Write-Host "Dispatch dilewati sesuai parameter -SkipDispatch."
}
