import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../errors.js';
import { COOKIE_NAME, cookieOpts, requireAdmin } from '../middleware/auth.js';

const r = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan login, coba lagi beberapa menit lagi' },
});

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(1).max(200),
});

// POST /api/auth/login
r.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = loginBody.parse(req.body);

  const { rows } = await query('SELECT id, email, password_hash FROM admins WHERE email = $1', [email]);
  const admin = rows[0];
  const valid = admin && (await bcrypt.compare(password, admin.password_hash));

  if (!valid) throw new HttpError(401, 'Email atau password salah');

  const token = jwt.sign({ sub: admin.id, email: admin.email }, config.jwtSecret, { expiresIn: '8h' });
  res.cookie(COOKIE_NAME, token, { ...cookieOpts(), maxAge: 8 * 60 * 60 * 1000 });

  res.json({ data: { id: admin.id, email: admin.email } });
});

// POST /api/auth/logout
r.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOpts());
  res.json({ ok: true });
});

// GET /api/auth/me  (untuk cek sesi dari frontend)
r.get('/me', requireAdmin, (req, res) => {
  res.json({ data: { id: req.admin.sub, email: req.admin.email } });
});

export default r;
