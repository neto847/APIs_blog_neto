import { ZodError } from 'zod';

// Manejador de errores común a las dos APIs
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Datos inválidos', details: err.issues });
  }
  // JSON mal formado o cuerpo demasiado grande: error del cliente, no del servidor
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON mal formado' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Cuerpo demasiado grande' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
}
