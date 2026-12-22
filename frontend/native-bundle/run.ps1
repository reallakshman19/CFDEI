param([ValidateSet("prepare","run")][string]$Mode = "prepare")
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try { python runner.py $Mode; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } } finally { Pop-Location }
