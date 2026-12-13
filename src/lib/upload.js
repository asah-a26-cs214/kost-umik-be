import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { Storage } from '@google-cloud/storage';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const MAX_UPLOAD_DIMENSION = 1600;
const TARGET_STORED_BYTES = 600 * 1024;

const gcsBucket = config.gcsBucketName ? new Storage().bucket(config.gcsBucketName) : null;

if (!gcsBucket) {
  await fs.mkdir(config.uploadDir, { recursive: true });
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) {
      return cb(new HttpError(422, 'Format foto harus JPG, PNG, atau WEBP'));
    }
    cb(null, true);
  },
});

/** Memeriksa magic bytes dari buffer, karena mimetype dari klien bisa dipalsukan. */
export function checkImageSignature(buf, mimetype) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;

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
}

/**
 * Mengoptimalkan gambar sebelum disimpan: auto-rotate EXIF, resize maks 1600px,
 * strip metadata EXIF, dan konversi ke WebP terkompresi (adaptif agar file <= 5 MB seperti 4 MB tetap ringan).
 */
export async function optimizeImageBuffer(buf, mimetype) {
  let optimized = await sharp(buf)
    .rotate()
    .resize({
      width: MAX_UPLOAD_DIMENSION,
      height: MAX_UPLOAD_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();

  if (optimized.length > TARGET_STORED_BYTES) {
    const stronger = await sharp(buf)
      .rotate()
      .resize({
        width: MAX_UPLOAD_DIMENSION,
        height: MAX_UPLOAD_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 68 })
      .toBuffer();
    if (stronger.length < optimized.length) {
      optimized = stronger;
    }
  }

  if (optimized.length < buf.length || mimetype !== 'image/webp') {
    return {
      buffer: optimized,
      ext: '.webp',
      mimetype: 'image/webp',
    };
  }

  return {
    buffer: buf,
    ext: MIME_EXT[mimetype] || '.webp',
    mimetype,
  };
}

/** Menyimpan foto tervalidasi ke Google Cloud Storage (jika aktif) atau folder lokal. */
export async function storeUploadedFiles(files) {
  const stored = [];
  try {
    for (const file of files) {
      const optimized = await optimizeImageBuffer(file.buffer, file.mimetype);
      const filename = `${crypto.randomUUID()}${optimized.ext}`;

      if (gcsBucket) {
        const objectPath = `rooms/${filename}`;
        await gcsBucket.file(objectPath).save(optimized.buffer, {
          resumable: false,
          metadata: {
            contentType: optimized.mimetype,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        stored.push(objectPath);
      } else {
        await fs.writeFile(path.join(config.uploadDir, filename), optimized.buffer);
        stored.push(filename);
      }
    }
    return stored;
  } catch (err) {
    await removeStored(stored);
    throw err;
  }
}

/** Menghapus file dari GCS atau folder upload lokal. */
export async function removeStored(names) {
  if (!names?.length) return;

  if (gcsBucket) {
    await Promise.all(
      names.map((name) => gcsBucket.file(name).delete({ ignoreNotFound: true }).catch(() => {})),
    );
    return;
  }

  await Promise.all(
    names.map((name) => fs.unlink(path.join(config.uploadDir, name)).catch(() => {})),
  );
}
