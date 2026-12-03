#!/usr/bin/env bash
# Carga ~/datos.sql en la base del servidor. REEMPLAZA artículos, proyectos, media, ajustes y admin.
# Uso: bash ~/paquete/deploy/server/importar-datos.sh
set -euo pipefail

ARCHIVO="$HOME/datos.sql"
[ -f "$ARCHIVO" ] || { echo "No existe $ARCHIVO"; exit 1; }
read -r -p "Esto reemplaza los datos del servidor. Escribe SI para continuar: " r
[ "$r" = "SI" ] || { echo "Cancelado"; exit 1; }

sudo /usr/local/sbin/blog-respaldo
sudo mysql blog_neto < "$ARCHIVO"
(cd /opt/blog-neto && npm run migrate)
sudo systemctl restart blog-api-admin blog-api-metrics blog-web
rm -f "$ARCHIVO"
echo "Datos importados (se borró $ARCHIVO del servidor)."
