// Prueba las reglas de /api/v1 (ver API-V1.md). Monta el router en un servidor temporal sin sesión.
// Usa la base configurada en api-admin/.env: crea datos propios, los borra y restaura la plantilla por defecto.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { query, pool } from '../shared/src/db.js';
import { errorHandler } from '../shared/src/errors.js';
import { v1 } from '../api-admin/src/routes/v1.js';

const run = Date.now().toString(36);
const made = { templates: [], documents: [] };
let server;
let base;
let previousDefault;

before(async () => {
  [previousDefault] = await query('SELECT template_id FROM templates WHERE is_default = 1');
  const app = express();
  app.use(express.json());
  app.use('/api/v1', v1);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  for (const id of made.documents) await query('DELETE FROM documents WHERE document_id = ?', [id]);
  for (const id of made.templates) await query('DELETE FROM templates WHERE template_id = ?', [id]);
  await query('DELETE FROM idempotency_keys WHERE idem_key LIKE ?', [`prueba-${run}%`]);
  if (previousDefault) await query('UPDATE templates SET is_default = (template_id = ?)', [previousDefault.template_id]);
  server.close();
  await pool.end();
});

async function call(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const template = (name, extra = {}) => ({
  name: `Prueba ${run} ${name}`,
  target_type: 'LANDING_PAGE',
  is_default: false,
  allow_published_edit: false,
  metadata_contract: [{ field_key: 'reading_time', expected_type: 'INT', is_required: true }],
  layout_structure: { regions: ['main_canvas'] },
  ...extra,
});
const doc = (name, templateId, extra = {}) => ({
  title: `Documento de prueba ${name}`,
  slug: `prueba-v1-${run}-${name}`,
  content_type: 'LANDING_PAGE',
  template_id: templateId,
  canvas_blocks: [{ block_type: 'PARAGRAPH', order_index: 1, content_payload: { text: 'hola' } }],
  ...extra,
});

async function newTemplate(name, extra) {
  const r = await call('POST', '/templates', template(name, extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.templates.push(r.body.template_id);
  return r.body.template_id;
}
async function newDocument(name, templateId, extra) {
  const r = await call('POST', '/documents', doc(name, templateId, extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.documents.push(r.body.document_id);
  return r.body.document_id;
}

let fixed; // plantilla que no permite editar publicados
let editable; // plantilla que sí lo permite

test('plantillas: creación, nombre repetido y contrato vacío', async () => {
  fixed = await newTemplate('fija');
  editable = await newTemplate('editable', { allow_published_edit: true });
  assert.match(fixed, UUID7);
  assert.equal((await call('POST', '/templates', template('fija'))).status, 409);
  assert.equal((await call('POST', '/templates', template('vacia', { metadata_contract: [] }))).status, 422);
});

test('plantillas: listado con cursor y atributos inmutables', async () => {
  const first = await call('GET', '/templates?target_type=LANDING_PAGE&limit=1');
  assert.equal(first.body.items.length, 1);
  assert.ok(first.body.next_cursor);
  const { target_type, allow_published_edit, ...update } = template('fija');
  assert.equal((await call('PUT', `/templates/${fixed}`, { ...update, target_type: 'DEV_BLOG' })).status, 409);
  assert.equal((await call('PUT', `/templates/${fixed}`, { ...update, allow_published_edit: true })).status, 409);
  assert.equal((await call('PUT', `/templates/${fixed}`, { ...update, is_default: true })).status, 200);
  assert.equal((await call('PUT', `/templates/${fixed}`, update)).status, 422);
  const defaults = await query('SELECT template_id FROM templates WHERE is_default = 1');
  assert.deepEqual(defaults.map((t) => t.template_id), [fixed]);
});

test('documentos: creación, reglas y publicación', async () => {
  const id = await newDocument('uno', fixed);
  assert.equal((await call('POST', '/documents', doc('uno', fixed))).status, 409);
  assert.equal((await call('POST', '/documents', doc('tipo', fixed, { content_type: 'DEV_BLOG' }))).status, 422);
  assert.equal((await call('POST', `/documents/${id}/publish`, {})).status, 422); // falta reading_time
  assert.equal((await call('POST', `/documents/${id}/archive`, {})).status, 409);
  const { content_type, ...update } = doc('uno', fixed, { metadata_values: { reading_time: 3 } });
  assert.equal((await call('PUT', `/documents/${id}`, update)).status, 200);
  const published = await call('POST', `/documents/${id}/publish`, {});
  assert.equal(published.body.status, 'PUBLICADO');
  assert.equal(published.body.frozen_template.allow_published_edit, false);
  assert.equal((await call('PUT', `/documents/${id}`, update)).status, 409);
  assert.equal((await call('DELETE', `/documents/${id}`)).status, 409);
  assert.equal((await call('POST', `/documents/${id}/archive`, {})).body.status, 'ARCHIVADO');
  assert.equal((await call('PUT', `/documents/${id}`, update)).status, 409);
  const full = await call('GET', `/documents/${id}`);
  assert.match(full.body.canvas_blocks[0].block_id, UUID7);
});

test('documentos: edición permitida tras publicar y borrado de borradores', async () => {
  const id = await newDocument('dos', editable, { metadata_values: { reading_time: 1 } });
  await call('POST', `/documents/${id}/publish`, {});
  const { content_type, ...update } = doc('dos', editable);
  assert.equal((await call('PUT', `/documents/${id}`, update)).status, 200);
  assert.equal((await call('PUT', `/documents/${id}`, { ...update, metadata_values: {} })).status, 422);
  const draft = await newDocument('borrador', editable);
  assert.equal((await call('DELETE', `/documents/${draft}`)).status, 204);
  assert.equal((await call('GET', `/documents/${draft}`)).status, 404);
});

test('Idempotency-Key repite la respuesta sin duplicar', async () => {
  const key = { 'Idempotency-Key': `prueba-${run}-1` };
  const a = await call('POST', '/documents', doc('idem', editable), key);
  made.documents.push(a.body.document_id);
  const b = await call('POST', '/documents', doc('idem', editable), key);
  assert.deepEqual(b, a);
  assert.equal((await call('POST', '/documents', doc('otro', editable), key)).status, 422);
});

test('borrar una plantilla reasigna sus borradores', async () => {
  const temp = await newTemplate('temporal');
  const id = await newDocument('movido', temp);
  assert.equal((await call('DELETE', `/templates/${temp}`, { fallback_template_id: '0192a3b4-0000-7000-8000-000000000000' })).status, 422);
  const r = await call('DELETE', `/templates/${temp}`, { fallback_template_id: editable });
  assert.equal(r.body.reassigned_drafts_count, 1);
  assert.equal((await call('GET', `/documents/${id}`)).body.template_id, editable);
});
