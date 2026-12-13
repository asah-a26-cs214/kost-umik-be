import multer from 'multer';
import { ZodError } from 'zod';
import { HttpError } from '../errors.js';

export function notFound(_req, res) {
  res.status(404).json({ error: 'Rute tidak ditemukan' });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(422).json({
      error: 'Validasi gagal',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Ukuran foto maksimal 5 MB per file.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Maksimal 10 foto dalam sekali unggah.' });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format JSON tidak valid' });
  }

  console.error(err);
  res.status(500).json({ error: 'Kesalahan internal server' });
}
