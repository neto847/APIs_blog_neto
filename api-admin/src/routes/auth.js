import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '@blog/shared/db.js';
import { config } from '@blog/shared/config.js';
import { COOKIE_NAME, signToken, requireAuth } from '@blog/shared/auth.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { error: 'Demasiados intentos, espera 15 minutos' },
});

// Hash falso para gastar el mismo tiempo cuando el email no existe
const DUMMY_HASH = bcrypt.hashSync('no-existe', 10);

const cookieOptions = {
  httpOnly: true, // el JavaScript del navegador no puede leerla (protege contra XSS)
  sameSite: 'lax',
  secure: config.isProd,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const rows = await query('SELECT id, password_hash, token_version FROM admin WHERE email = ?', [email]);
  const admin = rows[0];
  const ok = await bcrypt.compare(password, admin?.password_hash ?? DUMMY_HASH);
  if (!admin || !ok) return res.status(401).json({ error: 'Credenciales incorrectas' });

  res.cookie(COOKIE_NAME, signToken(admin.id, admin.token_version), cookieOptions);
  res.json({ ok: true });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json({ ok: true }));

// ---------- Cambiar contraseña ----------
// Límite propio: solo cuentan los intentos fallidos (contraseña actual incorrecta)
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: { error: 'Demasiados intentos, espera 15 minutos' },
});

// bcrypt solo usa los primeros 72 bytes: se rechaza lo que pase de ahí en vez de truncarlo en silencio
const passwordSchema = z.object({
  current_password: z.string().min(1, 'Escribe tu contraseña actual'),
  new_password: z
    .string()
    .min(10, 'La nueva contraseña debe tener al menos 10 caracteres')
    .refine((v) => Buffer.byteLength(v) <= 72, 'La nueva contraseña es demasiado larga (máx. 72 bytes)'),
});

router.post('/password', requireAuth, passwordLimiter, async (req, res) => {
  const { current_password, new_password } = passwordSchema.parse(req.body);
  const [admin] = await query('SELECT id, password_hash FROM admin WHERE id = ?', [req.adminId]);
  if (!admin || !(await bcrypt.compare(current_password, admin.password_hash))) {
    return res.status(403).json({ error: 'La contraseña actual no es correcta' });
  }
  if (await bcrypt.compare(new_password, admin.password_hash)) {
    return res.status(400).json({ error: 'La nueva contraseña debe ser distinta de la actual' });
  }

  const hash = await bcrypt.hash(new_password, 12);
  // Subir la versión invalida todos los tokens anteriores (otras sesiones abiertas)
  await query('UPDATE admin SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, admin.id]);
  const [{ token_version }] = await query('SELECT token_version FROM admin WHERE id = ?', [admin.id]);

  // Esta sesión sigue activa con un token nuevo
  res.cookie(COOKIE_NAME, signToken(admin.id, token_version), cookieOptions);
  res.json({ ok: true });
});

export default router;
