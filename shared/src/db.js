import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  charset: 'utf8mb4',
  timezone: 'Z',
  // En serverless cada instancia tiene su propio pool: pocas conexiones por instancia
  connectionLimit: config.isProd ? 3 : 10,
});

// Devuelve solo las filas (o el resultado de INSERT/UPDATE).
export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// Ejecuta varias consultas como una sola unidad: o se aplican todas o ninguna.
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const q = async (sql, params = []) => (await conn.query(sql, params))[0];
    const result = await fn(q);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
