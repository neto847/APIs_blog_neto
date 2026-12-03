# Compila el sitio y el panel en la laptop y crea deploy/out/blog-neto.tar.gz
# Uso:  powershell -ExecutionPolicy Bypass -File deploy/empaquetar.ps1
param([string]$Dominio = 'blogneto.duckdns.org')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

# Direcciones que quedan fijas dentro de lo compilado
$vars = @{
  API_URL            = 'http://127.0.0.1:4000'
  PUBLIC_API_URL     = "https://$Dominio"
  PUBLIC_METRICS_URL = "https://$Dominio"
  VITE_SITE_URL      = "https://$Dominio"
}
try {
  foreach ($k in $vars.Keys) { Set-Item "env:$k" $vars[$k] }
  npm run build -w web
  if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion del sitio' }
  npm run build -w admin
  if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion del panel' }
} finally {
  # Se limpian para no afectar al desarrollo local en esta terminal
  foreach ($k in $vars.Keys) { Remove-Item "env:$k" -ErrorAction SilentlyContinue }
}

New-Item -ItemType Directory -Force deploy/out | Out-Null
# Nunca se empaquetan los .env: el servidor genera sus propios secretos
tar -czf deploy/out/blog-neto.tar.gz --exclude=.env --exclude=node_modules `
  package.json package-lock.json shared api-admin api-metrics web/package.json web/dist admin/package.json admin/dist deploy/server
if ($LASTEXITCODE -ne 0) { throw 'Fallo el empaquetado' }
Write-Host 'Listo: deploy/out/blog-neto.tar.gz'
