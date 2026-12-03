# Exporta tu base local a deploy/out/datos.sql (sin las visitas de prueba).
# El archivo contiene el hash de tu contrasena: no lo compartas ni lo subas a GitHub.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$cfg = @{}
foreach ($line in Get-Content api-admin/.env) {
  if ($line -match '^\s*(DB_[A-Z]+)\s*=\s*(.*)$') { $cfg[$Matches[1]] = $Matches[2].Trim().Trim('"', "'") }
}
$db = $cfg.DB_NAME

$dump = (Get-Command mysqldump -ErrorAction SilentlyContinue).Source
if (-not $dump) {
  $dump = Get-ChildItem 'C:\Program Files\MySQL\MySQL Server *\bin\mysqldump.exe' | Select-Object -Last 1 -ExpandProperty FullName
}
if (-not $dump) { throw 'No se encontro mysqldump' }

New-Item -ItemType Directory -Force deploy/out | Out-Null
try {
  $env:MYSQL_PWD = $cfg.DB_PASSWORD
  & $dump "--host=$($cfg.DB_HOST)" "--port=$($cfg.DB_PORT)" "--user=$($cfg.DB_USER)" `
    --single-transaction --no-tablespaces --set-gtid-purged=OFF --hex-blob --default-character-set=utf8mb4 `
    "--ignore-table=$db.visits" "--ignore-table=$db.events" "--ignore-table=$db.idempotency_keys" `
    --result-file=deploy/out/datos.sql $db
  if ($LASTEXITCODE -ne 0) { throw 'Fallo la exportacion' }
} finally {
  Remove-Item env:MYSQL_PWD -ErrorAction SilentlyContinue
}
Write-Host 'Listo: deploy/out/datos.sql'
