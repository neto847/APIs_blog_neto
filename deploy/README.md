# Despliegue en AWS EC2

## Antes de empezar: juntar los dos repositorios

El paquete incluye las APIs, el sitio y el panel. En una copia de este repositorio:

1. Copia las carpetas `web/` y `admin/` de [frontend_blog_neto](https://github.com/neto847/frontend_blog_neto).
2. En `package.json` añade `"admin"` y `"web"` a `workspaces`.
3. Ejecuta `npm install`.

Una sola EC2 Ubuntu 24.04 (t3.micro) con IP elástica:

| Dirección | Qué sirve |
|---|---|
| `https://blogneto.duckdns.org` | Sitio público (Astro, puerto 4321) y `/api` |
| `https://admin.blogneto.duckdns.org` | Panel (archivos estáticos) y `/api` |

Detrás de Nginx: `api-admin` (4000), `api-metrics` (4001), el sitio (4321) y MySQL, todos solo en `127.0.0.1`.
En el grupo de seguridad solo van abiertos 22 (tu IP), 80 y 443.

Los comandos de la laptop son de PowerShell, desde la carpeta del proyecto.

## Primera vez

1. Compilar y empaquetar:
   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy/empaquetar.ps1
   ```
2. Exportar tus datos locales:
   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy/exportar-datos.ps1
   ```
3. Subir:
   ```powershell
   scp -i "$HOME\Downloads\blog-neto.pem" deploy/out/blog-neto.tar.gz deploy/out/datos.sql ubuntu@blogneto.duckdns.org:~
   ```
4. Entrar al servidor:
   ```powershell
   ssh -i "$HOME\Downloads\blog-neto.pem" ubuntu@blogneto.duckdns.org
   ```
5. Dentro del servidor:
   ```bash
   mkdir -p ~/paquete && tar -xzf ~/blog-neto.tar.gz -C ~/paquete
   sudo bash ~/paquete/deploy/server/instalar.sh blogneto.duckdns.org
   bash ~/paquete/deploy/server/actualizar.sh
   bash ~/paquete/deploy/server/importar-datos.sh
   ```
6. Activar HTTPS (Certbot pide un correo y aceptar sus términos):
   ```bash
   sudo certbot --nginx -d blogneto.duckdns.org -d admin.blogneto.duckdns.org --redirect
   ```
7. Entrar al panel, cambiar la contraseña y poner en Ajustes la URL pública `https://blogneto.duckdns.org`.

Sin HTTPS no se puede iniciar sesión: la cookie solo viaja cifrada.

## Actualizar después

Repite los pasos 1, 3 (sin `datos.sql`) y 4, y en el servidor:

```bash
rm -rf ~/paquete && mkdir ~/paquete && tar -xzf ~/blog-neto.tar.gz -C ~/paquete
bash ~/paquete/deploy/server/actualizar.sh
```

No vuelvas a importar datos: reemplazaría lo que hayas escrito en el servidor.

## Revisar problemas

```bash
systemctl status blog-api-admin blog-api-metrics blog-web
journalctl -u blog-api-admin -n 50 --no-pager
sudo tail -n 30 /var/log/nginx/error.log
```

## Respaldos

Diarios en `/var/backups/blog-neto` (se conservan 7). Para uno inmediato: `sudo blog-respaldo`.

## AWS Academy

Al terminar la sesión del laboratorio la instancia se detiene: pulsa **Start Lab** antes de usar el sitio.
Los servicios arrancan solos y la IP elástica se conserva.
