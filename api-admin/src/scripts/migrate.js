import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { config } from '@blog/shared/config.js';
import { uuid7 } from '../uuid7.js';

const { database, ...conn } = config.db;
const connection = await mysql.createConnection({ ...conn, multipleStatements: true });

await connection.query(
  `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
);
await connection.query(`USE \`${database}\``);
const sql = fs.readFileSync(new URL('../../../shared/db/schema.sql', import.meta.url), 'utf8');
await connection.query(sql);

// Migraciones para bases ya existentes (MySQL no tiene ADD COLUMN IF NOT EXISTS)
async function ensureColumn(table, column, ddl) {
  const [rows] = await connection.query(
    'SELECT 1 FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?',
    [database, table, column],
  );
  if (!rows.length) await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN ${column} ${ddl}`);
}
await ensureColumn('posts', 'cover_url', "VARCHAR(500) NOT NULL DEFAULT '' AFTER excerpt");
await ensureColumn('admin', 'token_version', 'INT UNSIGNED NOT NULL DEFAULT 0');
await ensureColumn('media', 'name', "VARCHAR(255) NOT NULL DEFAULT '' AFTER id");
await ensureColumn('projects', 'image_url', "VARCHAR(500) NOT NULL DEFAULT '' AFTER tech");
await ensureColumn('projects', 'featured', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER image_url');
await ensureColumn('projects', 'status', "ENUM('in_progress','done','paused') NOT NULL DEFAULT 'done' AFTER featured");

// Datos antiguos -> estructura nueva (solo si el destino está vacío, así es seguro repetirlo)
const [[{ n: careerCount }]] = await connection.query('SELECT COUNT(*) AS n FROM career');
if (careerCount === 0) {
  await connection.query(
    `INSERT INTO career (kind, title, institution, start_date, end_date, description, sort_order)
     SELECT 'experience', role, company, start_date, end_date, description, sort_order FROM experience`,
  );
}
const [[{ n: settingsCount }]] = await connection.query('SELECT COUNT(*) AS n FROM settings');
if (settingsCount === 0) {
  const [[p]] = await connection.query('SELECT * FROM profile WHERE id = 1');
  if (p) {
    const seed = {
      site_name: p.name ? `Blog de ${p.name}` : 'Mi blog',
      author_name: p.name,
      headline: p.headline,
      bio: p.bio,
      github_url: p.github_url,
      linkedin_url: p.linkedin_url,
      email_public: p.email_public,
    };
    for (const [k, v] of Object.entries(seed)) {
      await connection.query('INSERT IGNORE INTO settings (name, value) VALUES (?, ?)', [k, v ?? '']);
    }
  }
}

// La API v1 exige que siempre exista al menos una plantilla, y una por defecto
const [[{ n: templateCount }]] = await connection.query('SELECT COUNT(*) AS n FROM templates');
if (templateCount === 0) {
  await connection.query(
    `INSERT INTO templates (template_id, name, target_type, is_default, allow_published_edit, metadata_contract, layout_structure, created_at)
     VALUES (?, 'Plantilla básica', 'DEV_BLOG', 1, 0, ?, ?, UTC_TIMESTAMP(3))`,
    [
      uuid7(),
      JSON.stringify([{ field_key: 'reading_time', expected_type: 'INT', is_required: false }]),
      JSON.stringify({ regions: ['header', 'main_canvas', 'footer'] }),
    ],
  );
}

await connection.end();
console.log(`Base de datos "${database}" lista.`);
