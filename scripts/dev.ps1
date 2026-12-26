$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$python = Start-Process -FilePath ".venv/Scripts/python.exe" -ArgumentList "-m","api.index","--preview" -WindowStyle Hidden -PassThru
try { npm run dev } finally { if (!$python.HasExited) { Stop-Process -Id $python.Id } }
