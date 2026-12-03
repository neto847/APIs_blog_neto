// Prueba del contrato del CMS (ver CONTRATO-CMS.md).
// Requiere las dos APIs encendidas. Solo lee: no crea ni modifica datos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

const ADMIN = process.env.API_URL || 'http://localhost:4000';
const METRICS = process.env.METRICS_URL || 'http://localhost:4001';

const str = z.string();
const int = z.number().int();

const postSummary = z.object({
  id: int, title: str, slug: str, excerpt: str, cover_url: str,
  published_at: str, length: int, tags: z.array(str),
});
const postDetail = z.object({
  id: int, title: str, slug: str, excerpt: str, cover_url: str, content_md: str,
  published_at: str, updated_at: str, tags: z.array(str),
});
const project = z.object({
  id: int, title: str, description: str, repo_url: str, demo_url: str, image_url: str,
  featured: z.boolean(), status: z.enum(['in_progress', 'done', 'paused']), tech: z.array(str), sort_order: int,
});
const career = z.object({
  id: int, kind: z.enum(['experience', 'education', 'course', 'certification']), title: str, institution: str,
  start_date: str, end_date: str, description: str, credential_url: str, sort_order: int,
});
const SETTINGS = [
  'site_name', 'site_url', 'author_name', 'headline', 'bio', 'about', 'author_photo',
  'github_url', 'linkedin_url', 'x_url', 'instagram_url', 'youtube_url', 'website_url', 'email_public',
];
const settings = z.object(Object.fromEntries(SETTINGS.map((k) => [k, str])));

async function get(url) {
  const res = await fetch(url);
  assert.equal(res.status, 200, `${url} respondió ${res.status}`);
  return res.json();
}

function matches(schema, data, where) {
  const r = schema.safeParse(data);
  assert.ok(r.success, `${where} no cumple el contrato: ${r.success ? '' : JSON.stringify(r.error.issues)}`);
}

test('GET /api/settings', async () => {
  matches(settings, await get(`${ADMIN}/api/settings`), 'settings');
});

test('GET /api/posts y /api/posts/:slug', async () => {
  const list = await get(`${ADMIN}/api/posts`);
  matches(z.array(postSummary), list, 'posts');
  if (list.length) matches(postDetail, await get(`${ADMIN}/api/posts/${list[0].slug}`), 'post');
});

test('GET /api/posts/:slug inexistente devuelve 404', async () => {
  const res = await fetch(`${ADMIN}/api/posts/no-existe-contrato`);
  assert.equal(res.status, 404);
});

test('GET /api/portfolio', async () => {
  matches(z.object({ projects: z.array(project), career: z.array(career) }), await get(`${ADMIN}/api/portfolio`), 'portfolio');
});

test('GET /api/tags', async () => {
  matches(z.array(z.object({ name: str, posts: int })), await get(`${ADMIN}/api/tags`), 'tags');
});

test('Las rutas de administración exigen sesión', async () => {
  const urls = ['posts', 'projects', 'career', 'tags', 'media', 'settings'].map((p) => `${ADMIN}/api/admin/${p}`);
  urls.push(`${METRICS}/api/metrics/stats`);
  for (const url of urls) {
    const res = await fetch(url);
    assert.equal(res.status, 401, `${url} debería exigir sesión y respondió ${res.status}`);
  }
});

test('POST /api/analytics/visit ignora bots sin guardar nada', async () => {
  const res = await fetch(`${METRICS}/api/analytics/visit`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'User-Agent': 'contract-test-bot' },
    body: JSON.stringify({ path: '/', referrer: '' }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: null });
});
