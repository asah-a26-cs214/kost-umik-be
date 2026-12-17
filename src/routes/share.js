import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { query } from '../db.js';
import { config } from '../config.js';
import { ROOM_SELECT, mapRoom } from '../rooms.js';
import { getProperty } from '../property.js';
import { resolveRequestWebBaseUrl } from '../lib/publicWebUrl.js';
import { homeJsonLd, roomJsonLd } from '../lib/jsonLd.js';
import {
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  getRoomCoverUrl,
  buildRoomShareMeta,
  buildCatalogShareMeta,
  renderShareHtml,
} from '../lib/shareMeta.js';

const r = Router();
const PUBLIC_WHERE = "r.is_active = true AND r.verification_status = 'verified'";
const IMAGE_FETCH_TIMEOUT_MS = 8000;

function resolveWebBaseUrl(req) {
  return resolveRequestWebBaseUrl(req, config.publicWebUrl);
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

function escapeSvgText(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function renderFallbackOgImageBuffer(propertyName = 'Kost Umik Susi') {
  const safeName = escapeSvgText(propertyName.trim() || 'Kost Umik Susi');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}">
  <rect width="100%" height="100%" fill="#fef3c7" />
  <text x="600" y="295" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="84" font-weight="700" fill="#1c1917">${safeName}</text>
  <text x="600" y="375" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="42" font-weight="400" fill="#1c1917">Katalog kamar</text>
</svg>`;
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 85, progressive: true })
    .toBuffer();
}

async function sendCompressedThumbnail(res, sourceImageUrl, { fallbackTitle = 'Kost Umik Susi' } = {}) {
  if (!sourceImageUrl) {
    const fallback = await renderFallbackOgImageBuffer(fallbackTitle);
    res.set({
      'Content-Type': 'image/jpeg',
      'Content-Length': String(fallback.length),
      'Cache-Control': 'public, max-age=86400',
    });
    return res.send(fallback);
  }

  try {
    const rawBuffer = await loadImageBuffer(sourceImageUrl);
    const thumbnail = await sharp(rawBuffer)
      .rotate()
      .resize(OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 78, progressive: true })
      .toBuffer();

    res.set({
      'Content-Type': 'image/jpeg',
      'Content-Length': String(thumbnail.length),
      'Cache-Control': 'public, max-age=86400',
    });
    return res.send(thumbnail);
  } catch (err) {
    console.error('[share] thumbnail fallback:', err.message);
    try {
      const fallback = await renderFallbackOgImageBuffer(fallbackTitle);
      res.set({
        'Content-Type': 'image/jpeg',
        'Content-Length': String(fallback.length),
        'Cache-Control': 'public, max-age=3600',
      });
      return res.send(fallback);
    } catch {
      if (/^https?:\/\//i.test(sourceImageUrl)) {
        return res.redirect(302, sourceImageUrl);
      }
      return res.status(404).end();
    }
  }
}

// GET /share  atau  GET /share/  -> Open Graph + JSON-LD LodgingBusiness untuk beranda katalog
r.get(['/', ''], async (req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 30`),
  ]);

  const rooms = rows.map((row) => mapRoom(row));
  const webBaseUrl = resolveWebBaseUrl(req);
  const canonicalUrl = `${webBaseUrl}/`;
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';
  const meta = buildCatalogShareMeta(property, rooms, canonicalUrl, {
    imageUrlOverride: `${webBaseUrl}/share/image`,
  });
  const jsonLd = homeJsonLd({
    baseUrl: webBaseUrl,
    name: propertyName,
    address: property?.address || '',
    city: 'Surabaya',
  });

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml({ ...meta, jsonLd, jsonLdTestId: 'home-json-ld' }));
});

// GET /share/image  -> Gambar OG 1200x630 JPEG untuk beranda (foto sampul pertama atau kartu fallback)
r.get('/image', async (_req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 30`),
  ]);
  const rooms = rows.map((row) => mapRoom(row));
  let coverUrl = '';
  for (const room of rooms) {
    coverUrl = getRoomCoverUrl(room);
    if (coverUrl) break;
  }
  return sendCompressedThumbnail(res, coverUrl, {
    fallbackTitle: property?.name?.trim() || 'Kost Umik Susi',
  });
});

// GET /share/kamar/:code/image  -> Thumbnail OG 1200x630 JPEG per kamar (atau kartu fallback)
r.get('/kamar/:code/image', async (req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
      req.params.code,
    ]),
  ]);
  if (!rows.length) return res.status(404).end();

  const room = mapRoom(rows[0]);
  return sendCompressedThumbnail(res, getRoomCoverUrl(room), {
    fallbackTitle: property?.name?.trim() || 'Kost Umik Susi',
  });
});

// GET /share/kamar/:code  -> Open Graph + JSON-LD Product/Room dinamis per kamar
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
      noindex: true,
    });
    return res.status(404).type('html').send(html);
  }

  const room = mapRoom(rows[0]);
  const canonicalUrl = `${webBaseUrl}/kamar/${encodeURIComponent(room.code)}`;
  const version = room.updated_at ? `?v=${new Date(room.updated_at).getTime()}` : '';
  const meta = buildRoomShareMeta(room, property, canonicalUrl, {
    imageUrlOverride: `${webBaseUrl}/share/kamar/${encodeURIComponent(room.code)}/image${version}`,
  });
  const jsonLd = roomJsonLd(room, webBaseUrl);

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml({ ...meta, jsonLd, jsonLdTestId: 'room-json-ld' }));
});

export default r;
