import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

export const COOKIE_NAME = 'admin_token';

export function cookieOpts() {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSecure ? 'none' : 'lax',
    path: '/',
  };
}

export function requireAdmin(req, _res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return next(new HttpError(401, 'Belum login'));

  try {
    req.admin = jwt.verify(token, config.jwtSecret);
    next();
  } catch {
    next(new HttpError(401, 'Sesi tidak valid atau sudah berakhir'));
  }
}

/** Mengisi req.admin jika ada sesi valid, tanpa menolak request publik. */
export function optionalAdmin(req, _res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    try {
      req.admin = jwt.verify(token, config.jwtSecret);
    } catch {
      // abaikan token tidak valid untuk endpoint publik
    }
  }
  next();
}
