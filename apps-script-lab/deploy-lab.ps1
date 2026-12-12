param(
  [switch]$Push,
  [switch]$Deploy
)
$ErrorActionPreference = "Stop"
$ExpectedLabScriptId = "1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4"
$ExpectedLabDeploymentId = "AKfycbzKExEcroiw8NVCP8ZOPOh3SLfTP5ZVKtneAa40eArvgN3lni3F-RcEVwmucRUXBwOBtQ"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $Root
try {
  $Clasp = Get-Content ".clasp.json" -Raw | ConvertFrom-Json
  $Manifest = Get-Content "appsscript.json" -Raw | ConvertFrom-Json
  if ($Clasp.scriptId -ne $ExpectedLabScriptId) { throw "STOP: .clasp.json bukan Script ID LAB yang disetujui." }
  if ($Manifest.webapp.access -ne "MYSELF" -or $Manifest.webapp.executeAs -ne "USER_DEPLOYING") {
    throw "STOP: manifest wajib tetap private MYSELF / USER_DEPLOYING."
  }
  $Code = Get-Content "Code.gs" -Raw
  $ErpBackend = Get-Content "ErpBackend.gs" -Raw
  $ErpIndex = Get-Content "ErpIndex.html" -Raw
  $SelfTest = Get-Content "LabSelfTest.gs" -Raw
  if ($Code -notmatch "cskLabRequireDummySheet_" -or
      $Code -notmatch "cskLabGuardPost_\(payload\)" -or
      $ErpBackend -notmatch "cskLabErpApiRequest_" -or
      $ErpBackend -notmatch "ERP_SYNC_PAYLOAD_AREAS_" -or
      $ErpIndex -notmatch "CSK_ERP_MODE" -or
      $ErpIndex -notmatch "sync-safe-erp.js" -or
      $SelfTest -notmatch "1HLqHoCR2S3JGWzxi4C2VIGAIqhPez3uGgtcF8eEnFrg") {
    throw "STOP: guard atau spreadsheet LAB tidak cocok."
  }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js >= 22 wajib tersedia untuk menjalankan preflight." }
  $NodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
  if ($NodeMajor -lt 22) { throw "Node.js >= 22 diperlukan. Versi saat ini: $(& node -v)" }
  $Sources = @("Code.gs", "ErpBackend.gs", "LabSessionAuth.gs", "LabRequestGuard.gs", "LabSelfTest.gs", "LabHandlerVerification.gs", "TinyFishService.gs", "AppsScriptBridge.html")
  foreach ($Source in $Sources) {
    & node -e "new Function(require('node:fs').readFileSync(process.argv[1], 'utf8'))" $Source
    if ($LASTEXITCODE -ne 0) { throw "Pemeriksaan sintaks gagal: $Source" }
  }
  $Tests = @("prepare-clasp-auth.test.cjs", "lab-session-auth.test.cjs", "lab-apps-script-bridge.test.cjs", "lab-api-session-routing.test.cjs", "lab-backend-role-isolation.test.cjs", "lab-role-storage.test.cjs", "lab-deployment.test.cjs", "../lab-erp-assets/supplier-master.test.cjs", "../lab-erp-assets/material-master.test.cjs", "../lab-erp-assets/project-delivery.test.cjs", "tinyfish-service.test.cjs")
  foreach ($Test in $Tests) {
    & node $Test
    if ($LASTEXITCODE -ne 0) { throw "Pengujian gagal: $Test" }
  }
  Write-Host "Preflight PASS: target LAB exact, source guarded, manifest private." -ForegroundColor Green
  if (-not $Push -and -not $Deploy) {
    Write-Host "Preflight only. Use -Push to upload source; use -Deploy to upload and deploy."
    return
  }
  if (-not (Get-Command clasp -ErrorAction SilentlyContinue)) { throw "clasp CLI belum terpasang pada mesin ini." }
  clasp status
  if ($LASTEXITCODE -ne 0) { throw "clasp status gagal." }
  if ($Deploy) {
    $Deployments = & clasp deployments
    if ($LASTEXITCODE -ne 0) { throw "Tidak dapat membaca daftar deployment LAB." }
    if (($Deployments -join "`n") -notlike "*$ExpectedLabDeploymentId*") {
      throw "STOP: deployment ID yang diberikan tidak ditemukan pada Script ID LAB. Tidak membuat deployment baru."
    }
  }
  clasp push
  if ($LASTEXITCODE -ne 0) { throw "clasp push gagal." }
  if ($Deploy) {
    & clasp deploy -i $ExpectedLabDeploymentId -d "CSK Business OS private LAB owner-only"
    if ($LASTEXITCODE -ne 0) { throw "clasp redeploy gagal." }
  }
  Write-Host "Selesai. Manifest MYSELF tetap membatasi akses ke akun pemilik." -ForegroundColor Green
}
finally { Pop-Location }
