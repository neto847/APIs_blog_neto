import { Router } from 'express';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '@blog/shared/db.js';
import { config } from '@blog/shared/config.js';
import { requireAuth } from '@blog/shared/auth.js';
import { isBot, parseUA } from '@blog/shared/useragent.js';

// ================= Recolección (pública) =================
export const collect = Router();

collect.use(rateLimit({ windowMs: 60 * 1000, limit: 120 }));

// Hash anónimo: cambia cada día, así no se puede seguir a una persona entre días
function visitorHash(ip, ua) {
  const day = new Date().toISOString().slice(0, 10);
  return crypto.createHash('sha256').update(`${ip}|${ua}|${day}|${config.hashSecret}`).digest('hex');
}

function refererHost(ref) {
  try {
    return new URL(ref).hostname.slice(0, 255);
  } catch {
    return '';
  }
}

const visitSchema = z.object({
  path: z.string().startsWith('/').max(255),
  referrer: z.string().max(500).default(''),
});

collect.post('/visit', async (req, res) => {
  const ua = req.get('user-agent') || '';
  if (isBot(ua)) return res.json({ id: null });

  const { path, referrer } = visitSchema.parse(req.body);
  const { browser, os, device } = parseUA(ua);
  const publicId = crypto.randomBytes(16).toString('hex');

  await query(
    `INSERT INTO visits (public_id, visited_at, path, visitor_hash, referrer, device_type, browser, os, user_agent)
     VALUES (?, UTC_TIMESTAMP(), ?, ?, ?, ?, ?, ?, ?)`,
    [publicId, path, visitorHash(req.ip, ua), refererHost(referrer), device, browser, os, ua.slice(0, 255)],
  );
  res.status(201).json({ id: publicId });
});

const endSchema = z.object({ duration_ms: z.number().int().min(0) });

collect.post('/visit/:id/end', async (req, res) => {
  const { duration_ms } = endSchema.parse(req.body);
  const capped = Math.min(duration_ms, 60 * 60 * 1000);
  await query('UPDATE visits SET duration_ms = ? WHERE public_id = ?', [capped, req.params.id]);
  res.json({ ok: true });
});

const eventSchema = z.object({
  visit: z.string().length(32),
  type: z.string().regex(/^[a-z0-9_]{1,50}$/),
  meta: z.string().max(255).default(''),
});

collect.post('/event', async (req, res) => {
  const d = eventSchema.parse(req.body);
  const [visit] = await query('SELECT id FROM visits WHERE public_id = ?', [d.visit]);
  if (!visit) return res.status(404).json({ error: 'Visita desconocida' });
  await query('INSERT INTO events (visit_id, type, meta, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [
    visit.id,
    d.type,
    d.meta,
  ]);
  res.status(201).json({ ok: true });
});

// ================= Consulta (solo admin) =================
export const stats = Router();
stats.use(requireAuth);

stats.get('/stats', async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365);
  // Ventana alineada a días UTC completos: hoy y los (days-1) anteriores
  const since = 'visited_at >= UTC_DATE() - INTERVAL ? DAY';
  const span = days - 1;

  const [summary] = await query(
    `SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor_hash) AS visitors,
            COALESCE(ROUND(AVG(duration_ms)/1000), 0) AS avg_seconds
     FROM visits WHERE ${since}`,
    [span],
  );
  const rawByDay = await query(
    `SELECT DATE_FORMAT(visited_at, '%Y-%m-%d') AS day, COUNT(*) AS visits,
            COUNT(DISTINCT visitor_hash) AS visitors
     FROM visits WHERE ${since} GROUP BY day ORDER BY day`,
    [span],
  );
  // `col` viene siempre de una lista fija en el código (nunca del usuario)
  const group = (col) =>
    query(
      `SELECT ${col} AS name, COUNT(*) AS visits FROM visits
       WHERE ${since} AND ${col} <> '' GROUP BY ${col} ORDER BY visits DESC LIMIT 10`,
      [span],
    );
  const [topPaths, devices, browsers, referrers] = await Promise.all([
    group('path'),
    group('device_type'),
    group('browser'),
    group('referrer'),
  ]);
  const events = await query(
    `SELECT e.type AS name, COUNT(*) AS total FROM events e
     JOIN visits v ON v.id = e.visit_id WHERE v.${since} GROUP BY e.type ORDER BY total DESC`,
    [span],
  );

  // Serie continua: los días sin visitas aparecen con 0 (si no, la gráfica se deforma)
  const found = new Map(rawByDay.map((r) => [r.day, r]));
  const byDay = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86400000).toISOString().slice(0, 10);
    const r = found.get(day);
    byDay.push({ day, visits: Number(r?.visits ?? 0), visitors: Number(r?.visitors ?? 0) });
  }
  summary.avg_seconds = Number(summary.avg_seconds);

  res.json({ days, summary, byDay, topPaths, devices, browsers, referrers, events });
});
