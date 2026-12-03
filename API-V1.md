# API v1 · Plantillas y documentos por bloques

Versión sencilla de la especificación `cms-core-api`. Vive en `api-admin` y es independiente de los
artículos, proyectos y carrera: el panel y el sitio público actuales no cambian.

- Base: `http://localhost:4000/api/v1`
- Todas las rutas exigen la sesión del administrador (cookie `token`); sin ella responden 401.
- Ids: UUIDv7. Fechas: ISO 8601 en UTC.
- Errores: `{ "error": "..." }`. 400 datos mal formados, 404 no existe, 409 conflicto de estado o duplicado, 422 regla incumplida.
- Las rutas `POST` aceptan `Idempotency-Key` (opcional, 24 h).

## Plantillas

| # | Ruta | Entra | Sale | Reglas |
|---|---|---|---|---|
| 1 | `POST /templates` | `name`, `target_type`, `is_default`, `allow_published_edit`, `metadata_contract[]`, `layout_structure` | 201 | 409 nombre repetido; 422 contrato vacío |
| 2 | `GET /templates` | `?target_type`, `?cursor`, `?limit` | 200 `{ items, next_cursor }` | |
| 3 | `PUT /templates/:id` | `name`, `is_default`, `metadata_contract[]`, `layout_structure` | 200 | 409 cambiar `target_type` o `allow_published_edit`; 422 quitar la única por defecto |
| 4 | `DELETE /templates/:id` | `fallback_template_id` (opcional) | 200 `{ deleted_template_id, reassigned_drafts_count, active_fallback_template_id }` | 409 es la última; 422 sustituta inexistente |

## Documentos

| # | Ruta | Entra | Sale | Reglas |
|---|---|---|---|---|
| – | `GET /documents` | | 200 lista resumida (añadida) | |
| 5 | `POST /documents` | `title`, `slug`, `content_type`, `template_id`, `metadata_values`, `canvas_blocks[]` | 201 | 409 slug repetido; 422 plantilla inexistente o de otro tipo |
| 6 | `GET /documents/:id` | | 200 documento completo | 404 |
| 7 | `PUT /documents/:id` | `title`, `slug`, `template_id`, `metadata_values`, `canvas_blocks[]` | 200 | 409 archivado, o publicado sin permiso de edición; 422 metadatos |
| 11 | `POST /documents/:id/publish` | | 200 con `frozen_template` | 409 estado; 422 faltan metadatos obligatorios |
| 12 | `POST /documents/:id/archive` | | 200 | 409 si no está publicado |
| 13 | `DELETE /documents/:id` | | 204 | 409 publicado o archivado |

Bloque: `{ block_id?, block_type, order_index, content_payload, style_config? }`.
Regla de metadatos: `{ field_key, expected_type, is_required }`.

## Valores permitidos

En el PDF estas listas aparecen cortadas; se eligieron así (constantes en `api-admin/src/routes/v1.js`):

| Campo | Valores |
|---|---|
| `content_type`, `target_type` | `DEV_BLOG`, `LANDING_CV`, `LANDING_PAGE` |
| `block_type` | `HEADING`, `PARAGRAPH`, `CODE`, `IMAGE` |
| `expected_type` | `STRING`, `INT`, `BOOLEAN` |

Longitudes: `name` 3–100, `title` 5–200.

## No incluido

- Vista previa por WebSocket (8), revisión por agente (9 y 10) y métricas por documento (14). Las métricas generales siguen en `api-metrics`.
- Compilación estática: el sitio se genera en cada visita, por eso `recompilation_triggered` es `false`.
- El sitio público y el panel todavía no muestran estos documentos.

## Pruebas

```
npm run test:v1
```

Usa tu base local: crea datos de prueba, los borra y restaura la plantilla por defecto.
