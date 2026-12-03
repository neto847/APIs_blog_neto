import { Router } from 'express';
import { z } from 'zod';
import { query } from '@blog/shared/db.js';
import { requireAuth } from '@blog/shared/auth.js';
import { idSchema } from '@blog/shared/validate.js';

// Etiquetas con espacios permitidos ("base de datos"); el "#" es solo de presentación
const tagSchema = z.object({
  name: z
    .string()
    .trim()
    .transform((v) => v.replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase())
    .pipe(z.string().min(1, 'Escribe un nombre').max(50)),
});

// Público: etiquetas con artículos publicados
export const publicTags = Router();
publicTags.get('/', async (req, res) => {
  const rows = await query(
    `SELECT t.name, COUNT(p.id) AS posts FROM tags t
     JOIN post_tags pt ON pt.tag_id = t.id
     JOIN posts p ON p.id = pt.post_id AND p.status = 'published' AND p.published_at <= UTC_TIMESTAMP()
     GROUP BY t.id ORDER BY t.name`,
  );
  res.json(rows.map((r) => ({ name: r.name, posts: Number(r.posts) })));
});

// Admin
export const adminTags = Router();
adminTags.use(requireAuth);

adminTags.get('/', async (req, res) => {
  const rows = await query(
    `SELECT t.id, t.name, COUNT(pt.post_id) AS posts FROM tags t
     LEFT JOIN post_tags pt ON pt.tag_id = t.id GROUP BY t.id ORDER BY t.name`,
  );
  res.json(rows.map((r) => ({ ...r, posts: Number(r.posts) })));
});

function dup(err, res) {
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe una etiqueta con ese nombre' });
  throw err;
}

adminTags.post('/', async (req, res) => {
  const { name } = tagSchema.parse(req.body);
  try {
    const r = await query('INSERT INTO tags (name) VALUES (?)', [name]);
    res.status(201).json({ id: r.insertId, name, posts: 0 });
  } catch (err) {
    dup(err, res);
  }
});

adminTags.put('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { name } = tagSchema.parse(req.body);
  try {
    const r = await query('UPDATE tags SET name = ? WHERE id = ?', [name, id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'No encontrada' });
    res.json({ id, name });
  } catch (err) {
    dup(err, res);
  }
});

adminTags.delete('/:id', async (req, res) => {
  const r = await query('DELETE FROM tags WHERE id = ?', [idSchema.parse(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrada' });
  res.json({ ok: true });
});
