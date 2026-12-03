#!/usr/bin/env bash
# Copia comprimida de la base; conserva las 7 más recientes en /var/backups/blog-neto
set -euo pipefail

DIR=/var/backups/blog-neto
install -d -m 700 "$DIR"
umask 077
mysqldump --single-transaction --no-tablespaces --hex-blob blog_neto | gzip > "$DIR/blog_neto-$(date +%F-%H%M%S).sql.gz"
ls -1t "$DIR"/*.sql.gz | tail -n +8 | xargs -r rm -f
