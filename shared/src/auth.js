import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';

export const COOKIE_NAME = 'token';

// `ver` es la versión de sesión del admin: al cambiar la contraseña sube y
// los tokens anteriores dejan de valer (se cierran las otras sesiones).
export function signToken(adminId, ver = 0) {
  return jwt.sign({ sub: adminId, ver }, config.jwtSecret, { expiresIn: '7d' });
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada' });
  }
  const [admin] = await query('SELECT token_version FROM admin WHERE id = ?', [payload.sub]);
  if (!admin || admin.token_version !== (payload.ver ?? 0)) {
    return res.status(401).json({ error: 'Sesión cerrada. Inicia sesión de nuevo' });
  }
  req.adminId = payload.sub;
  next();
}
