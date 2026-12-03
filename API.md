# Documentación de la API

Dos servicios REST en Node + Express con una base MySQL.

| Servicio | URL local | Función |
|---|---|---|
| `api-admin` | `http://localhost:4000` | CMS: sesión, artículos, proyectos, carrera, etiquetas, media, ajustes y `/api/v1` |
| `api-metrics` | `http://localhost:4001` | Registro anónimo de visitas y estadísticas |

## Convenciones

- Cuerpos y respuestas en JSON (excepto la subida y descarga de archivos).
- **Sesión:** `POST /api/auth/login` deja la cookie `token` (JWT, `httpOnly`, 7 días). Las rutas marcadas 🔒 la exigen.
- **Errores:** `{ "error": "mensaje" }`.

| Código | Significado |
|---|---|
| 400 | Datos inválidos (incluye `details`) o JSON mal formado |
| 401 | Sin sesión o sesión caducada |
| 404 | No existe |
| 409 | Duplicado o conflicto de estado |
| 413 | Cuerpo demasiado grande |
| 415 | Formato de archivo no permitido |
| 422 | Regla incumplida (solo `/api/v1`) |
| 429 | Demasiadas peticiones |
| 500 | Error interno |

`GET /api/health` en cada servicio devuelve `{ ok, service }`.

---

## Sesión · api-admin

| Método y ruta | Entra | Sale |
|---|---|---|
| `POST /api/auth/login` | `email`, `password` | 200 `{ ok }` + cookie. 401 credenciales. Máx. 10 fallos cada 15 min |
| `POST /api/auth/logout` | | 200 `{ ok }` |
| `GET /api/auth/me` 🔒 | | 200 `{ ok }` |
| `POST /api/auth/password` 🔒 | `current_password`, `new_password` (10 caracteres o más, máx. 72 bytes) | 200. 403 contraseña actual incorrecta. Cierra las demás sesiones |

## Rutas públicas de lectura · api-admin

| Método y ruta | Sale |
|---|---|
| `GET /api/posts?tag=` | Lista de artículos visibles |
| `GET /api/posts/:slug` | Un artículo visible. 404 si no |
| `GET /api/portfolio` | `{ projects, career }` |
| `GET /api/tags` | `[{ name, posts }]` |
| `GET /api/settings` | Ajustes del sitio |
| `GET /api/media/:id` | El archivo |

Los campos de cada respuesta están en [CONTRATO-CMS.md](CONTRATO-CMS.md).

## Artículos 🔒

| Método y ruta | Entra | Sale |
|---|---|---|
| `GET /api/admin/posts` | | Todos los artículos con `status` y `tags` |
| `GET /api/admin/posts/meta/tags` | | Nombres de etiquetas |
| `GET /api/admin/posts/:id` | | Artículo completo |
| `POST /api/admin/posts` | Artículo | 201 `{ id, slug }`. 409 slug repetido |
| `PUT /api/admin/posts/:id` | Artículo | 200 `{ id, slug }` |
| `POST /api/admin/posts/:id/duplicate` | | 201 `{ id, slug }` (copia en borrador) |
| `DELETE /api/admin/posts/:id` | | 200 `{ ok }` |

Artículo: `title` (1–200), `slug?` (se genera del título), `excerpt` (máx. 500), `cover_url` (`/api/media/N` o http), `content_md` (obligatorio), `status` (`draft` / `published`), `published_at?` (ISO UTC; futura = programada), `tags[]` (máx. 10).

## Proyectos y carrera 🔒

| Método y ruta | Sale |
|---|---|
| `GET /api/admin/projects` · `GET /api/admin/career` | Lista |
| `POST /api/admin/projects` · `POST /api/admin/career` | 201 `{ id }` |
| `PUT /api/admin/projects/:id` · `PUT /api/admin/career/:id` | 200 `{ ok }` |
| `DELETE /api/admin/projects/:id` · `DELETE /api/admin/career/:id` | 200 `{ ok }` |

Proyecto: `title` (obligatorio), `description`, `repo_url`, `demo_url`, `image_url`, `featured`, `status` (`in_progress` / `done` / `paused`), `tech[]`, `sort_order`.

Carrera: `kind` (`experience` / `education` / `course` / `certification`), `title` (obligatorio), `institution`, `start_date`, `end_date`, `description`, `credential_url`, `sort_order`.

## Etiquetas 🔒

| Método y ruta | Entra | Sale |
|---|---|---|
| `GET /api/admin/tags` | | `[{ id, name, posts }]` |
| `POST /api/admin/tags` | `name` | 201. 409 repetida |
| `PUT /api/admin/tags/:id` | `name` | 200 `{ id, name }` |
| `DELETE /api/admin/tags/:id` | | 200 `{ ok }` |

## Media 🔒

| Método y ruta | Entra | Sale |
|---|---|---|
| `GET /api/admin/media` | | `[{ id, name, mime, size, created_at, url }]` |
| `POST /api/admin/media` | El archivo como cuerpo; cabecera `X-File-Name` | 201. PNG, JPG, WEBP, AVIF, GIF o PDF, máx. 4 MB |
| `GET /api/admin/media/:id/usage` | | `{ usedIn[] }` |
| `DELETE /api/admin/media/:id?force=1` | | 200. 409 si está en uso y no se fuerza |

## Ajustes 🔒

| Método y ruta | Entra | Sale |
|---|---|---|
| `GET /api/admin/settings` | | Ajustes |
| `PUT /api/admin/settings` | Todos los ajustes (los que falten quedan vacíos) | 200 ajustes guardados |

## Plantillas y documentos 🔒

Rutas bajo `/api/v1`: ver [API-V1.md](API-V1.md).

---

## Métricas · api-metrics

Recolección pública (cualquier origen, máx. 120 peticiones por minuto). Acepta `application/json` o `text/plain`.

| Método y ruta | Entra | Sale |
|---|---|---|
| `POST /api/analytics/visit` | `path`, `referrer?` | 201 `{ id }`. Bots: 200 `{ id: null }` sin guardar |
| `POST /api/analytics/visit/:id/end` | `duration_ms` | 200 `{ ok }` |
| `POST /api/analytics/event` | `visit`, `type`, `meta?` | 201. 404 visita desconocida |
| `GET /api/metrics/stats?days=30` 🔒 | `days` 1–365 | `{ days, summary, byDay, topPaths, devices, browsers, referrers, events }` |

**Privacidad:** no se guarda la IP. Se guarda un hash de IP, navegador, día y secreto, que cambia cada día.
