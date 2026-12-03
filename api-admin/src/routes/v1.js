// API v1: plantillas y documentos por bloques (versión sencilla de la especificación cms-core-api).
// Es independiente de /api/posts: no modifica los artículos, proyectos ni carrera existentes.
// La sesión se exige al montar el router (ver app.js).
import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { query, withTransaction } from '@blog/shared/db.js';
import { uuid7 } from '../uuid7.js';

export const CONTENT_TYPES = ['DEV_BLOG', 'LANDING_CV', 'LANDING_PAGE'];
export const BLOCK_TYPES = ['HEADING', 'PARAGRAPH', 'CODE', 'IMAGE'];
export const FIELD_TYPES = ['STRING', 'INT', 'BOOLEAN'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => { throw new HttpError(status, message); };

const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const iso = (d) => (d ? new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const object = z.record(z.string(), z.any());
const uuid = z.uuid();

const field = z.object({
  field_key: z.string().trim().min(1).max(60),
  expected_type: z.enum(FIELD_TYPES),
  is_required: z.boolean(),
});
const templateFields = {
  name: z.string().trim().min(3).max(100),
  is_default: z.boolean(),
  metadata_contract: z.array(field).max(40),
  layout_structure: object,
};
const templateCreate = z.object({ ...templateFields, target_type: z.enum(CONTENT_TYPES), allow_published_edit: z.boolean() });
const templateUpdate = z.object({ ...templateFields, target_type: z.string().optional(), allow_published_edit: z.boolean().optional() });

const block = z.object({
  block_id: uuid.optional(),
  block_type: z.enum(BLOCK_TYPES),
  order_index: z.number().int().positive(),
  content_payload: object,
  style_config: object.optional(),
});
const documentFields = {
  title: z.string().trim().min(5).max(200),
  slug: z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  metadata_values: object.optional(),
  canvas_blocks: z.array(block).max(500),
};
const documentCreate = z.object({ ...documentFields, content_type: z.enum(CONTENT_TYPES), template_id: uuid });
const documentUpdate = z.object({ ...documentFields, template_id: uuid.optional(), content_type: z.string().optional() });

// ---------- Reglas compartidas ----------

function checkContract(contract) {
  if (!contract.length) fail(422, 'metadata_contract no puede estar vacío');
  if (new Set(contract.map((f) => f.field_key)).size !== contract.length) fail(422, 'field_key repetido en metadata_contract');
}

// Devuelve los problemas de metadata_values frente al contrato de la plantilla
function checkMetadata(contract, values = {}) {
  const ok = {
    STRING: (v) => typeof v === 'string' && v.trim() !== '',
    INT: (v) => Number.isInteger(v),
    BOOLEAN: (v) => typeof v === 'boolean',
  };
  const problems = [];
  for (const f of contract) {
    const v = values[f.field_key];
    if (v === undefined || v === null) {
      if (f.is_required) problems.push(`falta ${f.field_key}`);
    } else if (!ok[f.expected_type](v)) problems.push(`${f.field_key} debe ser ${f.expected_type}`);
  }
  if (problems.length) fail(422, `metadata_values no cumple la plantilla: ${problems.join(', ')}`);
}

function prepareBlocks(blocks) {
  if (!blocks.length) fail(422, 'canvas_blocks necesita al menos un bloque');
  if (new Set(blocks.map((b) => b.order_index)).size !== blocks.length) fail(422, 'order_index repetido en canvas_blocks');
  const out = blocks.map((b) => ({ ...b, block_id: b.block_id || uuid7() })).sort((a, b) => a.order_index - b.order_index);
  if (new Set(out.map((b) => b.block_id)).size !== out.length) fail(422, 'block_id repetido en canvas_blocks');
  return out;
}

const templateRow = (t) => ({
  template_id: t.template_id,
  name: t.name,
  target_type: t.target_type,
  is_default: !!t.is_default,
  allow_published_edit: !!t.allow_published_edit,
  metadata_contract: json(t.metadata_contract),
  layout_structure: json(t.layout_structure),
  created_at: iso(t.created_at),
});
const documentRow = (d) => ({
  document_id: d.document_id,
  title: d.title,
  slug: d.slug,
  content_type: d.content_type,
  status: d.status,
  template_id: d.template_id,
  frozen_template: d.frozen_template ? json(d.frozen_template) : null,
  metadata_values: json(d.metadata_values),
  canvas_blocks: json(d.canvas_blocks),
  latest_review: null,
  updated_at: iso(d.updated_at),
  published_at: iso(d.published_at),
});

const one = async (q, sql, id, what) => {
  const [row] = await q(sql, [id]);
  if (!row) fail(404, `${what} no existe`);
  return row;
};
const getTemplate = (q, id, lock = '') => one(q, `SELECT * FROM templates WHERE template_id = ? ${lock}`, id, 'La plantilla');
const getDocument = (q, id, lock = '') => one(q, `SELECT * FROM documents WHERE document_id = ? ${lock}`, id, 'El documento');

async function matchingTemplate(q, templateId, contentType) {
  const [t] = await q('SELECT * FROM templates WHERE template_id = ? FOR SHARE', [templateId]);
  if (!t) fail(422, 'template_id no existe');
  if (t.target_type !== contentType) fail(422, 'El target_type de la plantilla no coincide con content_type');
  return t;
}

// Exactamente una plantilla por defecto
const makeDefault = (q, id) => q('UPDATE templates SET is_default = (template_id = ?)', [id]);

const duplicate = (message) => (err) => { if (err.code === 'ER_DUP_ENTRY') fail(409, message); throw err; };

// POST con cabecera opcional Idempotency-Key: repetir la misma petición (24 h) devuelve la misma respuesta
const idempotent = (fn) => async (req, res) => {
  const key = req.get('Idempotency-Key');
  if (!key) {
    const r = await fn(req);
    return res.status(r.status).json(r.body);
  }
  if (key.length > 100) fail(422, 'Idempotency-Key demasiado larga');
  const route = req.path.slice(0, 150);
  const hash = createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex');
  await query('DELETE FROM idempotency_keys WHERE created_at < UTC_TIMESTAMP() - INTERVAL 24 HOUR');
  try {
    await query('INSERT INTO idempotency_keys (idem_key, route, request_hash, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [key, route, hash]);
  } catch (err) {
    if (err.code !== 'ER_DUP_ENTRY') throw err;
    const [prev] = await query('SELECT * FROM idempotency_keys WHERE idem_key = ? AND route = ?', [key, route]);
    if (prev && prev.request_hash !== hash) fail(422, 'Idempotency-Key ya usada con otros datos');
    if (!prev?.status) fail(409, 'La petición original todavía se está procesando');
    return res.status(prev.status).json(json(prev.response));
  }
  try {
    const r = await fn(req);
    await query('UPDATE idempotency_keys SET status = ?, response = ? WHERE idem_key = ? AND route = ?', [r.status, JSON.stringify(r.body), key, route]);
    res.status(r.status).json(r.body);
  } catch (err) {
    await query('DELETE FROM idempotency_keys WHERE idem_key = ? AND route = ?', [key, route]);
    throw err;
  }
};

export const v1 = Router();

// ---------- Plantillas ----------

// 1. Crear
v1.post('/templates', idempotent(async (req) => {
  const t = templateCreate.parse(req.body);
  checkContract(t.metadata_contract);
  const id = uuid7();
  const row = await withTransaction(async (q) => {
    const all = await q('SELECT template_id FROM templates FOR UPDATE');
    await q(
      `INSERT INTO templates (template_id, name, target_type, is_default, allow_published_edit, metadata_contract, layout_structure, created_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [id, t.name, t.target_type, t.allow_published_edit ? 1 : 0, JSON.stringify(t.metadata_contract), JSON.stringify(t.layout_structure)],
    ).catch(duplicate('Ya existe una plantilla con ese name'));
    if (t.is_default || !all.length) await makeDefault(q, id);
    return templateRow(await getTemplate(q, id));
  });
  const { metadata_contract, layout_structure, ...body } = row;
  return { status: 201, body };
}));

// 2. Listar (paginación por cursor)
v1.get('/templates', async (req, res) => {
  const f = z.object({
    target_type: z.enum(CONTENT_TYPES).optional(),
    cursor: uuid.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }).parse(req.query);
  const where = [];
  const params = [];
  if (f.target_type) { where.push('target_type = ?'); params.push(f.target_type); }
  if (f.cursor) { where.push('template_id > ?'); params.push(f.cursor); }
  const rows = await query(
    `SELECT * FROM templates ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY template_id LIMIT ?`,
    [...params, f.limit + 1],
  );
  const items = rows.slice(0, f.limit).map(templateRow);
  res.json({ items, next_cursor: rows.length > f.limit ? items.at(-1).template_id : null });
});

// 3. Actualizar
v1.put('/templates/:id', async (req, res) => {
  const t = templateUpdate.parse(req.body);
  const body = await withTransaction(async (q) => {
    await q('SELECT template_id FROM templates FOR UPDATE');
    const cur = await getTemplate(q, req.params.id);
    if (t.target_type !== undefined && t.target_type !== cur.target_type) fail(409, 'target_type no se puede cambiar');
    if (t.allow_published_edit !== undefined && t.allow_published_edit !== !!cur.allow_published_edit) fail(409, 'allow_published_edit no se puede cambiar');
    if (!t.is_default && cur.is_default) fail(422, 'Debe haber una plantilla por defecto: marca otra como predeterminada');
    checkContract(t.metadata_contract);
    await q('UPDATE templates SET name = ?, metadata_contract = ?, layout_structure = ? WHERE template_id = ?', [
      t.name, JSON.stringify(t.metadata_contract), JSON.stringify(t.layout_structure), cur.template_id,
    ]).catch(duplicate('Ya existe una plantilla con ese name'));
    if (t.is_default) await makeDefault(q, cur.template_id);
    return templateRow(await getTemplate(q, cur.template_id));
  });
  res.json(body);
});

// 4. Eliminar, reasignando los borradores
v1.delete('/templates/:id', async (req, res) => {
  const fallbackId = req.body?.fallback_template_id ?? req.query.fallback_template_id;
  const body = await withTransaction(async (q) => {
    const all = await q('SELECT template_id, target_type, is_default FROM templates ORDER BY created_at DESC, template_id DESC FOR UPDATE');
    const cur = all.find((t) => t.template_id === req.params.id);
    if (!cur) fail(404, 'La plantilla no existe');
    if (all.length === 1) fail(409, 'No se puede eliminar la última plantilla');
    const others = all.filter((t) => t !== cur);
    const fallback = fallbackId === undefined ? null : others.find((t) => t.template_id === fallbackId);
    if (fallbackId !== undefined && !fallback) fail(422, 'fallback_template_id no existe');
    // Sin sustituta indicada: la más reciente, dando preferencia a las del mismo tipo
    const target = fallback || others.find((t) => t.target_type === cur.target_type) || others[0];
    const moved = await q("UPDATE documents SET template_id = ? WHERE template_id = ? AND status IN ('BORRADOR', 'EN_REVISION')", [target.template_id, cur.template_id]);
    await q('DELETE FROM templates WHERE template_id = ?', [cur.template_id]);
    if (cur.is_default) await makeDefault(q, target.template_id);
    return { deleted_template_id: cur.template_id, reassigned_drafts_count: moved.affectedRows, active_fallback_template_id: target.template_id };
  });
  res.json(body);
});

// ---------- Documentos ----------

// Listado resumido (no está en la especificación; sirve para encontrar los ids)
v1.get('/documents', async (req, res) => {
  res.json((await query('SELECT document_id, title, slug, content_type, status, updated_at FROM documents ORDER BY updated_at DESC'))
    .map((d) => ({ ...d, updated_at: iso(d.updated_at) })));
});

// 5. Crear borrador
v1.post('/documents', idempotent(async (req) => {
  const d = documentCreate.parse(req.body);
  const blocks = prepareBlocks(d.canvas_blocks);
  const id = uuid7();
  const doc = await withTransaction(async (q) => {
    await matchingTemplate(q, d.template_id, d.content_type);
    await q(
      `INSERT INTO documents (document_id, slug, title, content_type, template_id, metadata_values, canvas_blocks, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [id, d.slug, d.title, d.content_type, d.template_id, JSON.stringify(d.metadata_values || {}), JSON.stringify(blocks)],
    ).catch(duplicate('El slug ya está registrado'));
    return documentRow(await getDocument(q, id));
  });
  const { document_id, status, slug, template_id, updated_at } = doc;
  return { status: 201, body: { document_id, status, slug, template_id, updated_at } };
}));

// 6. Obtener
v1.get('/documents/:id', async (req, res) => {
  res.json(documentRow(await getDocument(query, req.params.id)));
});

// 7. Editar
v1.put('/documents/:id', async (req, res) => {
  const d = documentUpdate.parse(req.body);
  const blocks = prepareBlocks(d.canvas_blocks);
  const body = await withTransaction(async (q) => {
    const cur = documentRow(await getDocument(q, req.params.id, 'FOR UPDATE'));
    if (cur.status === 'ARCHIVADO') fail(409, 'Un documento archivado no se puede editar');
    if (d.content_type !== undefined && d.content_type !== cur.content_type) fail(409, 'content_type no se puede cambiar');
    const metadata = d.metadata_values ?? cur.metadata_values;
    const templateId = d.template_id ?? cur.template_id;
    if (cur.status === 'PUBLICADO') {
      if (!cur.frozen_template.allow_published_edit) fail(409, 'La plantilla no permite editar documentos publicados');
      if (templateId !== cur.template_id) fail(409, 'No se puede cambiar la plantilla de un documento publicado');
      checkMetadata(cur.frozen_template.metadata_contract, metadata);
    } else if (templateId !== cur.template_id) {
      await matchingTemplate(q, templateId, cur.content_type);
    }
    const status = cur.status === 'EN_REVISION' ? 'BORRADOR' : cur.status;
    await q(
      'UPDATE documents SET title = ?, slug = ?, template_id = ?, metadata_values = ?, canvas_blocks = ?, status = ?, updated_at = UTC_TIMESTAMP() WHERE document_id = ?',
      [d.title, d.slug, templateId, JSON.stringify(metadata), JSON.stringify(blocks), status, cur.document_id],
    ).catch(duplicate('El slug ya está registrado'));
    const saved = documentRow(await getDocument(q, cur.document_id));
    // No hay compilación estática: el sitio se genera en cada visita
    return { document_id: saved.document_id, status, updated_at: saved.updated_at, recompilation_triggered: false };
  });
  res.json(body);
});

// 11. Publicar: congela una copia de la plantilla dentro del documento
v1.post('/documents/:id/publish', idempotent(async (req) => {
  z.object({ override_review_warnings: z.boolean().optional() }).parse(req.body ?? {});
  const body = await withTransaction(async (q) => {
    const cur = documentRow(await getDocument(q, req.params.id, 'FOR UPDATE'));
    if (!['BORRADOR', 'EN_REVISION'].includes(cur.status)) fail(409, `No se puede publicar un documento en estado ${cur.status}`);
    const t = templateRow(await getTemplate(q, cur.template_id, 'FOR SHARE'));
    checkMetadata(t.metadata_contract, cur.metadata_values);
    const frozen = { layout_structure: t.layout_structure, metadata_contract: t.metadata_contract, allow_published_edit: t.allow_published_edit };
    await q(
      "UPDATE documents SET status = 'PUBLICADO', frozen_template = ?, published_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE document_id = ?",
      [JSON.stringify(frozen), cur.document_id],
    );
    const saved = documentRow(await getDocument(q, cur.document_id));
    return { document_id: saved.document_id, status: saved.status, frozen_template: saved.frozen_template, published_at: saved.published_at };
  });
  return { status: 200, body };
}));

// 12. Archivar (definitivo)
v1.post('/documents/:id/archive', idempotent(async (req) => {
  const body = await withTransaction(async (q) => {
    const cur = await getDocument(q, req.params.id, 'FOR UPDATE');
    if (cur.status !== 'PUBLICADO') fail(409, 'Solo se archivan documentos publicados');
    await q("UPDATE documents SET status = 'ARCHIVADO', updated_at = UTC_TIMESTAMP() WHERE document_id = ?", [cur.document_id]);
    const saved = documentRow(await getDocument(q, cur.document_id));
    return { document_id: saved.document_id, status: saved.status, updated_at: saved.updated_at };
  });
  return { status: 200, body };
}));

// 13. Eliminar borrador
v1.delete('/documents/:id', async (req, res) => {
  await withTransaction(async (q) => {
    const cur = await getDocument(q, req.params.id, 'FOR UPDATE');
    if (['PUBLICADO', 'ARCHIVADO'].includes(cur.status)) fail(409, 'Los documentos publicados o archivados no se eliminan');
    await q('DELETE FROM documents WHERE document_id = ?', [cur.document_id]);
  });
  res.status(204).end();
});

v1.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  next(err);
});
