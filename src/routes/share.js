import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { query } from '../db.js';
import { config } from '../config.js';
import { ROOM_SELECT, mapRoom } from '../rooms.js';
import { getProperty } from '../property.js';
import {
  getRoomCoverUrl,
  buildRoomShareMeta,
  buildCatalogShareMeta,
  renderShareHtml,
} from '../lib/shareMeta.js';

const r = Router();
const PUBLIC_WHERE = "r.is_active = true AND r.verification_status = 'verified'";
const IMAGE_FETCH_TIMEOUT_MS = 8000;

function resolveWebBaseUrl(req) {
  const forwardedHost = req.get('x-forwarded-host');
  if (forwardedHost && /^[A-Za-z0-9.-]+(:\d+)?$/.test(forwardedHost)) {
    const proto = req.get('x-forwarded-proto') === 'http' ? 'http' : 'https';
    return `${proto}://${forwardedHost}`;
  }
  return config.publicWebUrl;
}

async function loadImageBuffer(imageUrl) {
  if (/^https?:\/\//i.test(imageUrl)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(imageUrl, { signal: controller.signal });
      if (!res.ok) throw new Error(`Gagal mengambil foto sumber (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }

  const filename = path.basename(imageUrl);
  return fs.readFile(path.join(config.uploadDir, filename));
}

async function sendCompressedThumbnail(res, sourceImageUrl) {
  if (!sourceImageUrl) {
    return res.status(404).end();
  }

  try {
    const rawBuffer = await loadImageBuffer(sourceImageUrl);
    const thumbnail = await sharp(rawBuffer)
      .rotate()
      .resize(800, 600, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 75, progressive: true })
      .toBuffer();

    res.set({
      'Content-Type': 'image/jpeg',
      'Content-Length': String(thumbnail.length),
      'Cache-Control': 'public, max-age=86400',
    });
    return res.send(thumbnail);
  } catch (err) {
    console.error('[share] thumbnail fallback:', err.message);
    if (/^https?:\/\//i.test(sourceImageUrl)) {
      return res.redirect(302, sourceImageUrl);
    }
    return res.status(404).end();
  }
}

// GET /share  atau  GET /share/  -> Open Graph untuk halaman utama katalog
r.get(['/', ''], async (req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 30`),
  ]);

  const rooms = rows.map((row) => mapRoom(row));
  const webBaseUrl = resolveWebBaseUrl(req);
  const canonicalUrl = `${webBaseUrl}/`;
  const meta = buildCatalogShareMeta(property, rooms, canonicalUrl, {
    imageUrlOverride: `${webBaseUrl}/share/image`,
  });

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml(meta));
});

// GET /share/image  -> Thumbnail terkompresi (800x600 JPEG < 100 KB) untuk katalog utama
r.get('/image', async (_req, res) => {
  const { rows } = await query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 30`);
  const rooms = rows.map((row) => mapRoom(row));
  let coverUrl = '';
  for (const room of rooms) {
    coverUrl = getRoomCoverUrl(room);
    if (coverUrl) break;
  }
  return sendCompressedThumbnail(res, coverUrl);
});

// GET /share/kamar/:code/image  -> Thumbnail terkompresi (800x600 JPEG < 100 KB) untuk preview WA
r.get('/kamar/:code/image', async (req, res) => {
  const { rows } = await query(`${ROOM_SELECT} WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
    req.params.code,
  ]);
  if (!rows.length) return res.status(404).end();

  const room = mapRoom(rows[0]);
  return sendCompressedThumbnail(res, getRoomCoverUrl(room));
});

// GET /share/kamar/:code  -> Open Graph dinamis per kamar (untuk WhatsApp/sosmed)
r.get('/kamar/:code', async (req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [req.params.code]),
  ]);

  const webBaseUrl = resolveWebBaseUrl(req);
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';

  if (!rows.length) {
    const html = renderShareHtml({
      siteName: propertyName,
      title: `Kamar Tidak Ditemukan | ${propertyName}`,
      description: `Kamar dengan kode ${req.params.code} tidak ditemukan atau belum tersedia di katalog ${propertyName}.`,
      imageUrl: '',
      canonicalUrl: `${webBaseUrl}/kamar/${encodeURIComponent(req.params.code)}`,
    });
    return res.status(404).type('html').send(html);
  }

  const room = mapRoom(rows[0]);
  const canonicalUrl = `${webBaseUrl}/kamar/${encodeURIComponent(room.code)}`;
  const version = room.updated_at ? `?v=${new Date(room.updated_at).getTime()}` : '';
  const meta = buildRoomShareMeta(room, property, canonicalUrl, {
    imageUrlOverride: `${webBaseUrl}/share/kamar/${encodeURIComponent(room.code)}/image${version}`,
  });

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml(meta));
});

export default r;
