# Contrato del CMS

Datos que el CMS entrega y el sitio público (repositorio del frontend) consume. Si cambias una ruta o un campo,
actualiza este archivo, `tests/contract.test.mjs` y el repositorio del frontend.

Comprobarlo (con las dos APIs encendidas):

```
npm run test:contract
```

Para otra dirección, define `API_URL` y `METRICS_URL`.

## Rutas públicas (sin sesión) · api-admin

| Ruta | Devuelve |
|---|---|
| `GET /api/settings` | Objeto de textos: `site_name`, `site_url`, `author_name`, `headline`, `bio`, `about`, `author_photo`, `github_url`, `linkedin_url`, `x_url`, `instagram_url`, `youtube_url`, `website_url`, `email_public`. Vacío = `""`. |
| `GET /api/posts` (`?tag=`) | Lista: `id`, `title`, `slug`, `excerpt`, `cover_url`, `published_at`, `length`, `tags[]`. Solo publicados cuya fecha ya llegó. |
| `GET /api/posts/:slug` | `id`, `title`, `slug`, `excerpt`, `cover_url`, `content_md`, `published_at`, `updated_at`, `tags[]`. 404 si no está visible. |
| `GET /api/portfolio` | `projects[]`: `id`, `title`, `description`, `repo_url`, `demo_url`, `image_url`, `featured` (booleano), `status` (`in_progress` / `paused` / `done`), `tech[]`, `sort_order`. `career[]`: `id`, `kind` (`experience` / `education` / `course` / `certification`), `title`, `institution`, `start_date`, `end_date`, `description`, `credential_url`, `sort_order`. |
| `GET /api/tags` | Lista: `name`, `posts` (artículos publicados). |
| `GET /api/media/:id` | El archivo (imagen o PDF). |

## Métricas · api-metrics

| Ruta | Función |
|---|---|
| `POST /api/analytics/visit` | `{ path, referrer }` → `{ id }` (`null` para bots). |
| `POST /api/analytics/visit/:id/end` | `{ duration_ms }`. |
| `POST /api/analytics/event` | `{ visit, type, meta }`. |
| `GET /api/metrics/stats?days=` | Solo con sesión de admin. |

## Formatos

- `content_md`: Markdown. Fórmulas en línea entre `$...$`.
- Imágenes propias: rutas relativas `/api/media/N`; el sitio les antepone `PUBLIC_API_URL`.
- Fechas de artículos: ISO 8601 en UTC.
- Todas las rutas `/api/admin/*` y `/api/metrics/*` exigen la cookie de sesión.

## Cuándo se ve un cambio

El sitio se genera en cada visita: basta con recargar. Los artículos tienen borrador, publicado y
programado. Ajustes, Proyectos y Carrera se publican al guardar.
