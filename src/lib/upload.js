import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

await fs.mkdir(config.uploadDir, { recursive: true });

export const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + MIME_EXT[file.mimetype]),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) {
      return cb(new HttpError(422, 'Format foto harus JPG, PNG, atau WEBP'));
    }
    cb(null, true);
  },
});

/** Memeriksa magic bytes, karena mimetype dari klien bisa dipalsukan. */
export async function checkImageSignature(filename, mimetype) {
  const handle = await fs.open(path.join(config.uploadDir, filename));
  try {
    const buf = Buffer.alloc(12);
    await handle.read(buf, 0, 12, 0);

    if (mimetype === 'image/jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimetype === 'image/png') {
      return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    if (mimetype === 'image/webp') {
      return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  } finally {
    await handle.close();
  }
}

/** Menghapus file dari folder upload. Nama file dianggap sudah aman (dibuat oleh server). */
export async function removeStored(names) {
  await Promise.all(
    names.map((name) => fs.unlink(path.join(config.uploadDir, name)).catch(() => {})),
  );
}
