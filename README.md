# APIs del blog personal (CMS y métricas)

Backend de un blog y portafolio con arquitectura desacoplada. La interfaz web está en
[frontend_blog_neto](https://github.com/neto847/frontend_blog_neto).

| Carpeta | Qué es | Puerto |
|---|---|---|
| `api-admin/` | API del CMS: sesión, artículos, proyectos, carrera, etiquetas, media, ajustes y `/api/v1` | 4000 |
| `api-metrics/` | API de métricas de visitas | 4001 |
| `shared/` | Configuración, base de datos, autenticación y esquema SQL | |
| `tests/` | Pruebas del contrato y de `/api/v1` | |

## Documentación

- [API.md](API.md): todas las rutas
- [API-V1.md](API-V1.md): plantillas y documentos por bloques
- [CONTRATO-CMS.md](CONTRATO-CMS.md): datos que consume el sitio público

## Puesta en marcha

Requiere Node 22.12 o superior y MySQL 8 o superior.

1. `npm install`
2. Copia `api-admin/.env.example` a `api-admin/.env` y `api-metrics/.env.example` a `api-metrics/.env`.
   Pon los datos de MySQL y secretos propios (`JWT_SECRET` y `HASH_SECRET` iguales en ambos).
3. `npm run migrate`
4. `npm run create-admin -- correo@ejemplo.com "una-contraseña-larga"`
5. `npm run dev:api` y, en otra terminal, `npm run dev:metrics`

## Pruebas

- `npm run test:contract`: con las dos APIs encendidas. Solo lee.
- `npm run test:v1`: usa la base configurada; crea datos de prueba y los borra.

## Despliegue

Desplegado en AWS EC2 (sitio: https://blogneto.duckdns.org). Guía y scripts en [deploy/README.md](deploy/README.md).
