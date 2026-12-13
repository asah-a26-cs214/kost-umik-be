import { Router } from 'express';
import { query } from '../db.js';
import { config } from '../config.js';
import { ROOM_SELECT, mapRoom } from '../rooms.js';
import { getProperty } from '../property.js';
import {
  buildRoomShareMeta,
  buildCatalogShareMeta,
  renderShareHtml,
} from '../lib/shareMeta.js';

const r = Router();
const PUBLIC_WHERE = "r.is_active = true AND r.verification_status = 'verified'";

function resolveWebBaseUrl(req) {
  const forwardedHost = req.get('x-forwarded-host');
  if (forwardedHost && /^[A-Za-z0-9.-]+(:\d+)?$/.test(forwardedHost)) {
    const proto = req.get('x-forwarded-proto') === 'http' ? 'http' : 'https';
    return `${proto}://${forwardedHost}`;
  }
  return config.publicWebUrl;
}

// GET /share  atau  GET /share/  -> Open Graph untuk halaman utama katalog
r.get(['/', ''], async (req, res) => {
  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 30`),
  ]);

  const rooms = rows.map((row) => mapRoom(row));
  const canonicalUrl = `${resolveWebBaseUrl(req)}/`;
  const meta = buildCatalogShareMeta(property, rooms, canonicalUrl);

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml(meta));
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
  const meta = buildRoomShareMeta(room, property, canonicalUrl);

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderShareHtml(meta));
});

export default r;
