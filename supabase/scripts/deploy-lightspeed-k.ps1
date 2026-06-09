<#
.SYNOPSIS
  Deploy the lightspeed-k Edge Function (uses npx if supabase is not on PATH).

.PARAMETER ProjectRef
  Supabase project ref (e.g. abcdefghijklmnop). If omitted, uses linked project.

.PARAMETER NoVerifyJwt
  Pass --no-verify-jwt on deploy (usually unnecessary if supabase/config.toml sets verify_jwt = false).
#>
param(
  [string] $ProjectRef = $env:SUPABASE_PROJECT_REF,
  [switch] $NoVerifyJwt
)

$ErrorActionPreference = "Stop"
# PSScriptRoot = .../supabase/scripts → repo root is two levels up
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Push-Location $RepoRoot
try {
  $npxArgs = @("--yes", "supabase@latest", "functions", "deploy", "lightspeed-k", "--workdir", "supabase")
  if ($ProjectRef) {
    $npxArgs += @("--project-ref", $ProjectRef)
  }
  if ($NoVerifyJwt) {
    $npxArgs += "--no-verify-jwt"
  }
  Write-Host "Running: npx $($npxArgs -join ' ')" -ForegroundColor Cyan
  & npx @npxArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Done. Callback URL: https://<project-ref>.supabase.co/functions/v1/lightspeed-k?op=callback" -ForegroundColor Green
}
finally {
  Pop-Location
}
