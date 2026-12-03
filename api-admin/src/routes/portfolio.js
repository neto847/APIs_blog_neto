import { Router } from 'express';
import { z } from 'zod';
import { query } from '@blog/shared/db.js';
import { requireAuth } from '@blog/shared/auth.js';
import { urlField, imageField, idSchema } from '@blog/shared/validate.js';

const parseTech = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

// ---------- Público: proyectos y carrera ----------
export const publicPortfolio = Router();

publicPortfolio.get('/', async (req, res) => {
  const projects = await query(
    "SELECT * FROM projects ORDER BY FIELD(status, 'in_progress', 'paused', 'done'), featured DESC, sort_order, id",
  );
  const career = await query('SELECT * FROM career ORDER BY sort_order, id');
  res.json({
    projects: projects.map((p) => ({ ...p, featured: !!p.featured, tech: parseTech(p.tech) })),
    career,
  });
});

// ---------- Admin: proyectos ----------
export const adminProjects = Router();
adminProjects.use(requireAuth);

const projectSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: z.string().max(5000).default(''),
  repo_url: urlField(255),
  demo_url: urlField(255),
  image_url: imageField,
  featured: z.boolean().default(false),
  status: z.enum(['in_progress', 'done', 'paused']).default('done'),
  tech: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  sort_order: z.number().int().default(0),
});

const projectRow = (r) => ({ ...r, featured: !!r.featured, tech: parseTech(r.tech) });

adminProjects.get('/', async (req, res) => {
  const rows = await query('SELECT * FROM projects ORDER BY sort_order, id');
  res.json(rows.map(projectRow));
});

adminProjects.post('/', async (req, res) => {
  const d = projectSchema.parse(req.body);
  const r = await query(
    `INSERT INTO projects (title, description, repo_url, demo_url, image_url, featured, status, tech, sort_order)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [d.title, d.description, d.repo_url, d.demo_url, d.image_url, d.featured ? 1 : 0, d.status, JSON.stringify(d.tech), d.sort_order],
  );
  res.status(201).json({ id: r.insertId });
});

adminProjects.put('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const d = projectSchema.parse(req.body);
  const r = await query(
    `UPDATE projects SET title=?, description=?, repo_url=?, demo_url=?, image_url=?, featured=?, status=?, tech=?, sort_order=?
     WHERE id=?`,
    [d.title, d.description, d.repo_url, d.demo_url, d.image_url, d.featured ? 1 : 0, d.status, JSON.stringify(d.tech), d.sort_order, id],
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});

adminProjects.delete('/:id', async (req, res) => {
  const r = await query('DELETE FROM projects WHERE id = ?', [idSchema.parse(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});

// ---------- Admin: carrera (experiencia, formación, cursos, certificaciones) ----------
export const adminCareer = Router();
adminCareer.use(requireAuth);

const careerSchema = z.object({
  kind: z.enum(['experience', 'education', 'course', 'certification']),
  title: z.string().trim().min(1).max(200),
  institution: z.string().trim().max(200).default(''),
  start_date: z.string().trim().max(20).default(''),
  end_date: z.string().trim().max(20).default(''),
  description: z.string().max(5000).default(''),
  credential_url: urlField(500),
  sort_order: z.number().int().default(0),
});

adminCareer.get('/', async (req, res) => {
  res.json(await query('SELECT * FROM career ORDER BY sort_order, id'));
});

adminCareer.post('/', async (req, res) => {
  const d = careerSchema.parse(req.body);
  const r = await query(
    `INSERT INTO career (kind, title, institution, start_date, end_date, description, credential_url, sort_order)
     VALUES (?,?,?,?,?,?,?,?)`,
    [d.kind, d.title, d.institution, d.start_date, d.end_date, d.description, d.credential_url, d.sort_order],
  );
  res.status(201).json({ id: r.insertId });
});

adminCareer.put('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const d = careerSchema.parse(req.body);
  const r = await query(
    `UPDATE career SET kind=?, title=?, institution=?, start_date=?, end_date=?, description=?, credential_url=?, sort_order=?
     WHERE id=?`,
    [d.kind, d.title, d.institution, d.start_date, d.end_date, d.description, d.credential_url, d.sort_order, id],
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});

adminCareer.delete('/:id', async (req, res) => {
  const r = await query('DELETE FROM career WHERE id = ?', [idSchema.parse(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
});
