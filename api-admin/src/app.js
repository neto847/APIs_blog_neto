// API ADMIN: autenticación, artículos y portafolio (rutas públicas de lectura + rutas protegidas).
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from '@blog/shared/config.js';
import { errorHandler } from '@blog/shared/errors.js';
import authRouter from './routes/auth.js';
import { publicPosts, adminPosts } from './routes/posts.js';
import { publicMedia, adminMedia } from './routes/media.js';
import { publicTags, adminTags } from './routes/tags.js';
import { publicSettings, adminSettings } from './routes/settings.js';
import { publicPortfolio, adminProjects, adminCareer } from './routes/portfolio.js';
import { v1 } from './routes/v1.js';
import { requireAuth } from '@blog/shared/auth.js';

export const app = express();

// Detrás de un proxy (Vercel, nginx) hay que confiar en él para ver la IP real
if (config.isProd) app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: [...config.adminOrigins, ...config.publicOrigins], credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'api-admin' }));
app.use('/api/auth', authRouter);
app.use('/api/posts', publicPosts);
app.use('/api/portfolio', publicPortfolio);
app.use('/api/media', publicMedia);
app.use('/api/admin/media', adminMedia);
app.use('/api/admin/posts', adminPosts);
app.use('/api/admin/projects', adminProjects);
app.use('/api/admin/career', adminCareer);
app.use('/api/admin/tags', adminTags);
app.use('/api/admin/settings', adminSettings);
app.use('/api/tags', publicTags);
app.use('/api/settings', publicSettings);
app.use('/api/v1', requireAuth, v1);

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(errorHandler);
