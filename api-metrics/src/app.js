// API MÉTRICAS: recolección anónima de visitas (pública) y consulta de estadísticas (solo admin).
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from '@blog/shared/config.js';
import { errorHandler } from '@blog/shared/errors.js';
import { collect, stats } from './routes/analytics.js';

export const app = express();

if (config.isProd) app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// 1) Recolección: abierto a cualquier origen, sin cookies.
//    Acepta text/plain porque navigator.sendBeacon lo usa para evitar el preflight.
app.use(
  '/api/analytics',
  cors({ origin: true }),
  express.json({ type: ['application/json', 'text/plain'], limit: '10kb' }),
  collect,
);

// 2) Consulta: solo el panel, con cookie de sesión.
app.use(cors({ origin: config.adminOrigins, credentials: true }));
app.use(cookieParser());
app.use('/api/metrics', stats);

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'api-metrics' }));
app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(errorHandler);
