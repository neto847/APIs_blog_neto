import { Router } from 'express';
import { z } from 'zod';
import { query } from '@blog/shared/db.js';
import { requireAuth } from '@blog/shared/auth.js';
import { urlField, imageField, emailField } from '@blog/shared/validate.js';

const text = (max) => z.string().trim().max(max).default('');

// Lista cerrada de ajustes: nada fuera de ella llega a la base de datos
const settingsSchema = z.object({
  site_name: text(100),
  site_url: urlField(255).transform((v) => v.replace(/\/+$/, '')),
  author_name: text(100),
  headline: text(200),
  bio: text(500),
  about: text(5000),
  author_photo: imageField,
  github_url: urlField(255),
  linkedin_url: urlField(255),
  x_url: urlField(255),
  instagram_url: urlField(255),
  youtube_url: urlField(255),
  website_url: urlField(255),
  email_public: emailField,
});

const KEYS = Object.keys(settingsSchema.shape);

async function load() {
  const rows = await query('SELECT name, value FROM settings');
  const map = Object.fromEntries(rows.map((r) => [r.name, r.value]));
  return Object.fromEntries(KEYS.map((k) => [k, map[k] ?? '']));
}

// Público: lo que el sitio muestra
export const publicSettings = Router();
publicSettings.get('/', async (req, res) => res.json(await load()));

// Admin
export const adminSettings = Router();
adminSettings.use(requireAuth);
adminSettings.get('/', async (req, res) => res.json(await load()));
adminSettings.put('/', async (req, res) => {
  const d = settingsSchema.parse(req.body);
  for (const k of KEYS) {
    await query('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [k, d[k]]);
  }
  res.json(d);
});
