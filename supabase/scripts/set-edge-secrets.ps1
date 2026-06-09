<#
.SYNOPSIS
  Push secrets from an env file to Supabase (project-wide Edge secrets).

.PARAMETER EnvFile
  Path to env file (use supabase/functions/env.lightspeed-k.example as a template; keep real values in *.local.env).

.PARAMETER ProjectRef
  Supabase project ref. If omitted, uses linked project.
#>
param(
  [Parameter(Mandatory = $true)]
  [string] $EnvFile,
  [string] $ProjectRef = $env:SUPABASE_PROJECT_REF
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$resolvedEnv = if ([System.IO.Path]::IsPathRooted($EnvFile)) { $EnvFile } else { Join-Path $RepoRoot $EnvFile }
if (-not (Test-Path -LiteralPath $resolvedEnv)) {
  throw "Env file not found: $EnvFile (resolved: $resolvedEnv)"
}

Push-Location $RepoRoot
try {
  $npxArgs = @("--yes", "supabase@latest", "secrets", "set", "--env-file", (Resolve-Path $resolvedEnv).Path, "--workdir", "supabase")
  if ($ProjectRef) {
    $npxArgs += @("--project-ref", $ProjectRef)
  }
  Write-Host "Running: npx $($npxArgs -join ' ')" -ForegroundColor Cyan
  & npx @npxArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Secrets updated." -ForegroundColor Green
}
finally {
  Pop-Location
}
