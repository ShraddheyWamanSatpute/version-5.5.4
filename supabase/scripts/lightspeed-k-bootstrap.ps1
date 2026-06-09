<#
.SYNOPSIS
  One-shot: db push → secrets set → deploy lightspeed-k.

.PARAMETER EnvFile
  Path to env file with secrets (e.g. supabase/functions/env.lightspeed-k.local.env).

.PARAMETER ProjectRef
  Supabase project ref (or set SUPABASE_PROJECT_REF).
#>
param(
  [Parameter(Mandatory = $true)]
  [string] $EnvFile,
  [string] $ProjectRef = $env:SUPABASE_PROJECT_REF
)

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
if (-not $ProjectRef) {
  Write-Warning "No -ProjectRef and no env:SUPABASE_PROJECT_REF. Link first: npx supabase@latest link --workdir supabase"
}
& "$here\push-db.ps1" -ProjectRef $ProjectRef
& "$here\set-edge-secrets.ps1" -EnvFile $EnvFile -ProjectRef $ProjectRef
& "$here\deploy-lightspeed-k.ps1" -ProjectRef $ProjectRef
