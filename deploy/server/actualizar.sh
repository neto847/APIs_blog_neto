#!/usr/bin/env bash
# Instala la versión del paquete descomprimido en ~/paquete y reinicia los servicios.
# Uso (como ubuntu): bash ~/paquete/deploy/server/actualizar.sh
set -euo pipefail

ORIGEN="$(cd "$(dirname "$0")/../.." && pwd)"
APP=/opt/blog-neto

# Se reemplaza el código; los .env del servidor se conservan
rm -rf "$APP/shared" "$APP/api-admin/src" "$APP/api-metrics/src" "$APP/web/dist" "$APP/admin/dist"
cp -r "$ORIGEN"/package.json "$ORIGEN"/package-lock.json "$ORIGEN"/shared "$APP"/
for d in api-admin api-metrics web admin; do
  mkdir -p "$APP/$d"
  cp "$ORIGEN/$d/package.json" "$APP/$d/"
done
cp -r "$ORIGEN/api-admin/src" "$APP/api-admin/"
cp -r "$ORIGEN/api-metrics/src" "$APP/api-metrics/"
cp -r "$ORIGEN/web/dist" "$APP/web/"

cd "$APP"
npm ci --omit=dev --workspace=shared --workspace=api-admin --workspace=api-metrics --workspace=web
npm run migrate

sudo rm -rf /var/www/blog-admin
sudo cp -r "$ORIGEN/admin/dist" /var/www/blog-admin
sudo chmod -R a+rX /var/www/blog-admin

sudo systemctl restart blog-api-admin blog-api-metrics blog-web
sleep 5
for url in http://127.0.0.1:4000/api/health http://127.0.0.1:4001/api/health http://127.0.0.1:4321/; do
  curl -fsS -o /dev/null "$url" && echo "OK    $url" || { echo "FALLO $url"; exit 1; }
done
