import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { checkImageSignature, optimizeImageBuffer } from './upload.js';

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
