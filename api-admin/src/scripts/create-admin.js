// Uso: npm run create-admin -- correo@ejemplo.com "contraseña-larga"
import bcrypt from 'bcryptjs';
import { pool, query } from '@blog/shared/db.js';

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 10) {
  console.error('Uso: npm run create-admin -- <email> <contraseña de 10+ caracteres>');
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);
const [existing] = await query('SELECT id FROM admin LIMIT 1');
if (existing) {
  await query('UPDATE admin SET email = ?, password_hash = ?, token_version = token_version + 1 WHERE id = ?', [email, hash, existing.id]);
  console.log('Administrador actualizado.');
} else {
  await query('INSERT INTO admin (email, password_hash) VALUES (?, ?)', [email, hash]);
  console.log('Administrador creado.');
}
await pool.end();
