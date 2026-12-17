import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { checkImageSignature, optimizeImageBuffer } from './upload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('optimizeImageBuffer resizes oversized JPEG to <= 1600px WebP with smaller size', async () => {
  const largeJpeg = await sharp({
    create: {
      width: 2400,
      height: 1800,
      channels: 3,
      background: { r: 70, g: 130, b: 210 },
    },
  })
    .jpeg({ quality: 95 })
    .toBuffer();

  assert.equal(checkImageSignature(largeJpeg, 'image/jpeg'), true);

  const result = await optimizeImageBuffer(largeJpeg, 'image/jpeg');
  assert.equal(result.ext, '.webp');
  assert.equal(result.mimetype, 'image/webp');
  assert.equal(checkImageSignature(result.buffer, 'image/webp'), true);
  assert.ok(result.buffer.length < largeJpeg.length);

  const meta = await sharp(result.buffer).metadata();
  assert.ok(meta.width <= 1600);
  assert.ok(meta.height <= 1600);
});

test('seed 003_room_photos_from_reference.sql valid, transaksional, dan mencakup 20 kamar A/B', async () => {
  const seedPath = path.resolve(__dirname, '../../db/seeds/003_room_photos_from_reference.sql');
  const sql = await fs.readFile(seedPath, 'utf8');

  assert.match(sql, /^\s*(?:--.*\r?\n)*\s*BEGIN;/);
  assert.match(sql, /COMMIT;\s*$/);
  assert.doesNotMatch(sql, /\b(DELETE|TRUNCATE|DROP)\b/i);

  const rows = [
    ...sql.matchAll(/\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*(\d+)\s*,\s*(true|false)\s*\)/g),
  ];
  assert.equal(rows.length, 20);

  const expectedCodes = [
    'A-1', 'A-2', 'A-3', 'A-4',
    'B-1', 'B-2', 'B-3', 'B-4', 'B-5', 'B-6', 'B-7', 'B-8',
    'B-9', 'B-10', 'B-11', 'B-12', 'B-13', 'B-14', 'B-15', 'B-16',
  ];
  const codes = rows.map((m) => m[1]);
  assert.deepEqual(codes, expectedCodes);

  const storagePaths = new Set();
  for (const [, code, storagePath, sortOrder, isCover] of rows) {
    assert.match(
      storagePath,
      /^rooms\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/,
      `storage_path tidak valid untuk ${code}: ${storagePath}`,
    );
    assert.equal(storagePaths.has(storagePath), false, `storage_path duplikat: ${storagePath}`);
    storagePaths.add(storagePath);
    assert.equal(Number(sortOrder), 0);
    assert.equal(isCover, 'true');
  }
});
