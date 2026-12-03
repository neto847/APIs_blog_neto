import { z } from 'zod';

// Solo http(s) o vacío: evita enlaces tipo javascript: que se pintan en el sitio público
export const urlField = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .default('')
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'La URL debe empezar por http:// o https://');

// Imagen propia (/api/media/N) o URL http(s)
export const imageField = z
  .string()
  .trim()
  .max(500)
  .default('')
  .refine((v) => v === '' || /^\/api\/media\/\d+$/.test(v) || /^https?:\/\//i.test(v), 'Imagen inválida');

export const emailField = z
  .string()
  .trim()
  .max(255)
  .default('')
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido');

export const idSchema = z.coerce.number().int().positive();
