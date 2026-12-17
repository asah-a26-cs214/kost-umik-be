import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { config } from './config.js';
import { pool } from './db.js';
import { requireAdmin } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import publicRouter from './routes/public.js';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import shareRouter from './routes/share.js';
import sitemapRouter from './routes/sitemap.js';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

if (!config.gcsBucketName) {
  app.use(
    '/uploads',
    express.static(path.resolve(config.uploadDir), {
      dotfiles: 'deny',
      index: false,
      maxAge: '365d',
      immutable: true,
    }),
  );
}

app.use('/sitemap.xml', sitemapRouter);
app.use('/share', shareRouter);
app.use('/api', publicRouter);
app.use('/api/auth', authRouter);
app.use('/api/admin', requireAdmin, adminRouter);

app.use(notFound);
app.use(errorHandler);
