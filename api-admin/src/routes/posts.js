import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '@blog/shared/db.js';
import { slugify } from '@blog/shared/slug.js';
import { requireAuth } from '@blog/shared/auth.js';
import { idSchema } from '@blog/shared/validate.js';

// ---------- Utilidades ----------
async function attachTags(posts) {
  if (!posts.length) return posts;
  const rows = await query(
    `SELECT pt.post_id, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
     WHERE pt.post_id IN (?) ORDER BY t.name`,
    [posts.map((p) => p.id)],
  );
  const map = new Map();
  for (const r of rows) map.set(r.post_id, [...(map.get(r.post_id) ?? []), r.name]);
  return posts.map((p) => ({ ...p, tags: map.get(p.id) ?? [] }));
}

// Dentro de una transacción: si algo falla, el artículo no queda con etiquetas a medias
async function saveTags(q, postId, names) {
  await q('DELETE FROM post_tags WHERE post_id = ?', [postId]);
  const clean = (n) => n.replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const unique = [...new Set(names.map(clean).filter(Boolean))];
  for (const name of unique) {
    await q('INSERT IGNORE INTO tags (name) VALUES (?)', [name]);
    const [tag] = await q('SELECT id FROM tags WHERE name = ?', [name]);
    await q('INSERT IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)', [postId, tag.id]);
  }
}


// Solo se aceptan portadas propias (/api/media/N) o URLs http(s)
const coverSchema = z
  .string()
  .max(500)
  .default('')
  .refine((v) => v === '' || /^\/api\/media\/\d+$/.test(v) || /^https?:\/\//i.test(v), 'Portada inválida');

const postSchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z.string().trim().max(200).optional(),
  excerpt: z.string().max(500).default(''),
  cover_url: coverSchema,
  content_md: z.string().min(1),
  status: z.enum(['draft', 'published']).default('draft'),
  // Fecha de publicación (ISO, UTC). En el futuro = publicación programada.
  published_at: z.iso.datetime().nullish(),
  tags: z.array(z.string().max(50)).max(10).default([]),
});

const toSqlDate = (iso) => new Date(iso).toISOString().slice(0, 19).replace('T', ' ');

// ---------- Rutas públicas ----------
export const publicPosts = Router();
const LIVE = "status = 'published' AND published_at <= UTC_TIMESTAMP()";

publicPosts.get('/', async (req, res) => {
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
  const posts = await query(
    `SELECT id, title, slug, excerpt, cover_url, published_at, CHAR_LENGTH(content_md) AS length FROM posts
     WHERE ${LIVE}
       ${tag ? 'AND id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.name = ?)' : ''}
     ORDER BY published_at DESC`,
    tag ? [tag] : [],
  );
  res.json(await attachTags(posts));
});

publicPosts.get('/:slug', async (req, res) => {
  const rows = await query(
    `SELECT id, title, slug, excerpt, cover_url, content_md, published_at, updated_at FROM posts
     WHERE slug = ? AND ${LIVE}`,
    [req.params.slug],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Artículo no encontrado' });
  res.json((await attachTags(rows))[0]);
});

// ---------- Rutas de administración (protegidas) ----------
export const adminPosts = Router();
adminPosts.use(requireAuth);

adminPosts.get('/', async (req, res) => {
  const posts = await query(
    'SELECT id, title, slug, excerpt, cover_url, status, created_at, updated_at, published_at FROM posts ORDER BY created_at DESC',
  );
  res.json(await attachTags(posts));
});

// Etiquetas existentes (para las sugerencias del editor). Va antes de /:id.
adminPosts.get('/meta/tags', async (req, res) => {
  const rows = await query('SELECT name FROM tags ORDER BY name');
  res.json(rows.map((r) => r.name));
});

adminPosts.get('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const rows = await query('SELECT * FROM posts WHERE id = ?', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'No encontrado' });
  res.json((await attachTags(rows))[0]);
});

function handleDup(err, res) {
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un artículo con ese slug' });
  throw err;
}

adminPosts.post('/', async (req, res) => {
  const d = postSchema.parse(req.body);
  const slug = slugify(d.slug || d.title);
  const pubAt = d.status === 'published' ? toSqlDate(d.published_at ?? new Date().toISOString()) : null;
  try {
    const id = await withTransaction(async (q) => {
      const r = await q(
        `INSERT INTO posts (title, slug, excerpt, cover_url, content_md, status, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [d.title, slug, d.excerpt, d.cover_url, d.content_md, d.status, pubAt],
      );
      await saveTags(q, r.insertId, d.tags);
      return r.insertId;
    });
    res.status(201).json({ id, slug });
  } catch (err) {
    handleDup(err, res);
  }
});

adminPosts.put('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const d = postSchema.parse(req.body);
  const slug = slugify(d.slug || d.title);
  try {
    const found = await withTransaction(async (q) => {
      // Fecha explícita si se envía; si no, se conserva la anterior o se fija ahora
      const explicit = d.status === 'published' && d.published_at ? toSqlDate(d.published_at) : null;
      const r = await q(
        `UPDATE posts SET title=?, slug=?, excerpt=?, cover_url=?, content_md=?, status=?,
           published_at = CASE
             WHEN ? = 'draft' THEN published_at
             WHEN ? IS NOT NULL THEN ?
             WHEN published_at IS NULL THEN UTC_TIMESTAMP()
             ELSE published_at END
         WHERE id = ?`,
        [d.title, slug, d.excerpt, d.cover_url, d.content_md, d.status, d.status, explicit, explicit, id],
      );
      if (!r.affectedRows) return false;
      await saveTags(q, id, d.tags);
      return true;
    });
    if (!found) return res.status(404).json({ error: 'No encontrado' });
    res.json({ id, slug });
  } catch (err) {
    handleDup(err, res);
  }
});

// Copiar: crea un borrador nuevo con el mismo contenido, portada y etiquetas
adminPosts.post('/:id/duplicate', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const [orig] = await attachTags(await query('SELECT * FROM posts WHERE id = ?', [id]));
  if (!orig) return res.status(404).json({ error: 'No encontrado' });
  const title = `${orig.title.slice(0, 190)} (copia)`;
  const base = slugify(`${orig.slug}-copia`);
  const copy = await withTransaction(async (q) => {
    let slug = base;
    for (let n = 2; (await q('SELECT 1 FROM posts WHERE slug = ?', [slug])).length; n++) slug = `${base}-${n}`;
    const r = await q(
      `INSERT INTO posts (title, slug, excerpt, cover_url, content_md, status, published_at)
       VALUES (?, ?, ?, ?, ?, 'draft', NULL)`,
      [title, slug, orig.excerpt, orig.cover_url, orig.content_md],
    );
    await saveTags(q, r.insertId, orig.tags);
    return { id: r.insertId, slug };
  });
  res.status(201).json(copy);
});

adminPosts.delete('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const result = await query('DELETE FROM posts WHERE id = ?', [id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});
