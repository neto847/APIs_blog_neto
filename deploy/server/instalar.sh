#!/usr/bin/env bash
# Prepara una EC2 Ubuntu 24.04 recién creada. Se puede repetir: no pisa secretos ni certificados.
# Uso: sudo bash ~/paquete/deploy/server/instalar.sh blogneto.duckdns.org
set -euo pipefail

DOMINIO="${1:?Falta el dominio}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/blog-neto

# 1) Memoria de intercambio: la t3.micro solo tiene 1 GB
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2) Programas
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx mysql-server curl ca-certificates openssl certbot python3-certbot-nginx
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

# 3) MySQL solo local y con poca memoria
cat > /etc/mysql/mysql.conf.d/zz-blog.cnf <<'EOF'
[mysqld]
bind-address = 127.0.0.1
mysqlx = 0
performance_schema = OFF
innodb_buffer_pool_size = 128M
max_allowed_packet = 16M
EOF
systemctl restart mysql

# 4) Carpetas
install -d -o ubuntu -g ubuntu "$APP" "$APP/api-admin" "$APP/api-metrics" /var/www/blog-admin

# 5) Base de datos y variables de entorno (solo la primera vez)
if [ ! -f "$APP/api-admin/.env" ]; then
  DB_PASS="$(openssl rand -hex 24)"
  JWT="$(openssl rand -hex 48)"
  HASH="$(openssl rand -hex 48)"
  mysql <<EOF
CREATE DATABASE IF NOT EXISTS blog_neto CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'blog_neto_app'@'localhost' IDENTIFIED BY '$DB_PASS';
ALTER USER 'blog_neto_app'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON blog_neto.* TO 'blog_neto_app'@'localhost';
EOF
  for par in api-metrics:4001 api-admin:4000; do
    dir="${par%:*}"
    ( umask 077; cat > "$APP/$dir/.env" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=${par#*:}
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=blog_neto_app
DB_PASSWORD=$DB_PASS
DB_NAME=blog_neto
JWT_SECRET=$JWT
HASH_SECRET=$HASH
ADMIN_ORIGIN=https://admin.$DOMINIO
PUBLIC_ORIGIN=https://$DOMINIO
EOF
    )
    chown ubuntu:ubuntu "$APP/$dir/.env"
  done
fi

# 6) Servicios
cp "$AQUI"/systemd/blog-*.service "$AQUI"/systemd/blog-*.timer /etc/systemd/system/
install -m 750 "$AQUI/respaldo.sh" /usr/local/sbin/blog-respaldo
systemctl daemon-reload
systemctl enable blog-api-admin blog-api-metrics blog-web
systemctl enable --now blog-respaldo.timer

# 7) Nginx (si ya existe no se toca: Certbot lo modifica para HTTPS)
if [ ! -f /etc/nginx/sites-available/blog-neto ]; then
  sed "s/__DOMINIO__/$DOMINIO/g" "$AQUI/nginx.conf" > /etc/nginx/sites-available/blog-neto
fi
ln -sf /etc/nginx/sites-available/blog-neto /etc/nginx/sites-enabled/blog-neto
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "Instalación lista. Sigue con: bash ~/paquete/deploy/server/actualizar.sh"
