# Run once with an authenticated gcloud account and a project owned by the bar.
param([Parameter(Mandatory)][ValidatePattern('^[a-z][a-z0-9-]{4,28}[a-z0-9]$')][string]$Project)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!(Get-Command gcloud -ErrorAction SilentlyContinue)) { throw 'Установите Google Cloud CLI и выполните gcloud auth login в Opera GX' }
$account = "negorchit-menu@$Project.iam.gserviceaccount.com"
$target = Join-Path $PWD ".local/service-account.json"
if (Test-Path -LiteralPath $target) { throw 'Ключ уже существует. Повторный выпуск остановлен.' }
New-Item -ItemType Directory .local -Force | Out-Null
gcloud services enable drive.googleapis.com sheets.googleapis.com iam.googleapis.com --project=$Project
if ($LASTEXITCODE) { throw 'Не удалось включить API' }
$found = gcloud iam service-accounts list --project=$Project --filter="email=$account" --format="value(email)"
if ($LASTEXITCODE) { throw 'Проверьте доступ к проекту' }
if (!$found) {
    gcloud iam service-accounts create negorchit-menu --project=$Project --display-name="Negorchit menu"
    if ($LASTEXITCODE) { throw 'Не удалось создать аккаунт' }
} else {
    throw 'Аккаунт уже существует. Проверьте его права перед созданием нового ключа.'
}
gcloud iam service-accounts keys create $target --project=$Project --iam-account=$account
if ($LASTEXITCODE) { throw 'Ключ не выпущен. Проверьте правила Google Cloud для ключей сервисных аккаунтов.' }
Write-Output "Предоставьте доступ читателя к ТТК для $account и отключите доступ по ссылке."
