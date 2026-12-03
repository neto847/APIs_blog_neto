import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function required(name) {
  const v = process.env[name];
  if (!v || v.startsWith('cambia-esto')) {
    if (isProd) throw new Error(`Falta la variable de entorno ${name}`);
    console.warn(`[aviso] ${name} no está configurada: usando valor inseguro de desarrollo`);
    return 'dev-insecure-' + name;
  }
  return v;
}

const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  isProd,
  port: Number(process.env.PORT || 4000),
  // En el servidor es 127.0.0.1 (solo Nginx llega); sin definir escucha en todas las interfaces
  host: process.env.HOST || undefined,
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'blog_neto',
    // Las bases en la nube (TiDB, etc.) exigen conexión cifrada
    ...(process.env.DB_SSL === 'true' && { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } }),
  },
  jwtSecret: required('JWT_SECRET'),
  hashSecret: required('HASH_SECRET'),
  adminOrigins: list(process.env.ADMIN_ORIGIN),
  publicOrigins: list(process.env.PUBLIC_ORIGIN),
};
