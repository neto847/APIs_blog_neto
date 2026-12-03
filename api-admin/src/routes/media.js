import { Router, raw } from 'express';
import { query } from '@blog/shared/db.js';
import { requireAuth } from '@blog/shared/auth.js';
import { idSchema } from '@blog/shared/validate.js';

// 4 MB: es el máximo que admite una función de Vercel por petición
const MAX_BYTES = 4 * 1024 * 1024;

// Se comprueba el contenido real (firma del archivo), no solo el Content-Type que declara el cliente.
// SVG queda fuera a propósito: puede contener scripts.
function sniff(buf) {
  const head = (a, b) => buf.subarray(a, b).toString('latin1');
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && head(0, 4) === 'RIFF' && head(8, 12) === 'WEBP') return 'image/webp';
  if (buf.length > 12 && head(4, 8) === 'ftyp' && ['avif', 'avis'].includes(head(8, 12))) return 'image/avif';
  if (buf.length > 6 && /^GIF8[79]a$/.test(head(0, 6))) return 'image/gif';
  if (buf.length > 5 && head(0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'application/pdf': 'pdf' };

function cleanName(header, mime) {
  let name = '';
  try { name = decodeURIComponent(header || ''); } catch { name = ''; }
  name = name.replace(/[\\/\x00-\x1f"]/g, '').trim().slice(0, 200);
  return name || `archivo.${EXT[mime]}`;
}

// ---------- Público: sirve el archivo ----------
export const publicMedia = Router();
publicMedia.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(404).end();
  const [m] = await query('SELECT name, mime, data FROM media WHERE id = ?', [id]);
  if (!m) return res.status(404).end();
  res.set({
    'Content-Type': m.mime,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': 'public, max-age=31536000, immutable',
    // Un PDF se abre en el navegador; el nombre va codificado para no romper la cabecera
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(m.name || `archivo-${id}`)}`,
  });
  res.send(m.data);
});

// ---------- Admin ----------
export const adminMedia = Router();
adminMedia.use(requireAuth);

adminMedia.get('/', async (req, res) => {
  const rows = await query('SELECT id, name, mime, size, created_at FROM media ORDER BY id DESC');
  res.json(rows.map((r) => ({ ...r, url: `/api/media/${r.id}` })));
});

adminMedia.post('/', raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Archivo vacío' });
  const mime = sniff(buf);
  if (!mime) return res.status(415).json({ error: 'Formato no permitido (PNG, JPG, WEBP, AVIF, GIF o PDF)' });
  const name = cleanName(req.get('x-file-name'), mime);
  const r = await query('INSERT INTO media (name, mime, data, size) VALUES (?, ?, ?, ?)', [name, mime, buf, buf.length]);
  res.status(201).json({ id: r.insertId, name, mime, size: buf.length, url: `/api/media/${r.insertId}` });
});

// Dónde se usa un archivo (artículos, portadas, proyectos y ajustes)
async function usage(id) {
  const re = `/api/media/${id}([^0-9]|$)`;
  const posts = await query('SELECT title FROM posts WHERE content_md REGEXP ? OR cover_url REGEXP ?', [re, re]);
  const projects = await query('SELECT title FROM projects WHERE image_url REGEXP ?', [re]);
  const settings = await query('SELECT name FROM settings WHERE value REGEXP ?', [re]);
  return [
    ...posts.map((p) => `Artículo: ${p.title}`),
    ...projects.map((p) => `Proyecto: ${p.title}`),
    ...settings.map((s) => `Ajuste: ${s.name}`),
  ];
}

adminMedia.get('/:id/usage', async (req, res) => {
  res.json({ usedIn: await usage(idSchema.parse(req.params.id)) });
});

adminMedia.delete('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const usedIn = await usage(id);
  if (usedIn.length && req.query.force !== '1') {
    return res.status(409).json({ error: 'El archivo está en uso', usedIn });
  }
  const r = await query('DELETE FROM media WHERE id = ?', [id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});
