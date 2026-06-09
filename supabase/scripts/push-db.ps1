<#
.SYNOPSIS
  Apply pending Supabase migrations (db push) for the linked or specified project.

.PARAMETER ProjectRef
  Supabase project ref. If omitted, uses linked project (supabase link).
#>
param(
  [string] $ProjectRef = $env:SUPABASE_PROJECT_REF
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Push-Location $RepoRoot
try {
  $npxArgs = @("--yes", "supabase@latest", "db", "push", "--workdir", "supabase")
  if ($ProjectRef) {
    $npxArgs += @("--project-ref", $ProjectRef)
  }
  Write-Host "Running: npx $($npxArgs -join ' ')" -ForegroundColor Cyan
  & npx @npxArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Migrations applied." -ForegroundColor Green
}
finally {
  Pop-Location
}
