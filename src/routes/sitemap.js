import { Router } from 'express';
import { query } from '../db.js';
import { config } from '../config.js';
import { buildSitemapEntries, renderSitemapXml } from '../lib/sitemap.js';

const r = Router();

function resolveWebBaseUrl(req) {
  const forwardedHost = req.get('x-forwarded-host');
  if (forwardedHost && /^[A-Za-z0-9.-]+(:\d+)?$/.test(forwardedHost)) {
    const proto = req.get('x-forwarded-proto') === 'http' ? 'http' : 'https';
    return `${proto}://${forwardedHost}`;
  }
  return config.publicWebUrl;
}

// GET /sitemap.xml -> Sitemap dinamis dari kamar aktif terverifikasi (non-simulasi) + halaman publik
r.get('/', async (req, res) => {
  const baseUrl = resolveWebBaseUrl(req);

  const [faqResult, roomsResult] = await Promise.allSettled([
    query(
      `SELECT EXISTS (
         SELECT 1 FROM faq_entries WHERE active = true AND status = 'verified'
       ) AS has_faq`,
    ),
    query(
      `SELECT code, updated_at, is_active, verification_status, data_source
       FROM rooms
       WHERE is_active = true
         AND verification_status = 'verified'
         AND COALESCE(data_source, 'real') <> 'simulated'
       ORDER BY code ASC`,
    ),
  ]);

  let hasFaq = null;
  if (faqResult.status === 'fulfilled') {
    hasFaq = Boolean(faqResult.value.rows[0]?.has_faq);
  } else {
    console.error('sitemap_partial source=faq');
  }

  let rooms = null;
  if (roomsResult.status === 'fulfilled') {
    rooms = roomsResult.value.rows;
  } else {
    console.error('sitemap_partial source=rooms');
  }

  const entries = buildSitemapEntries({ baseUrl, hasFaq, rooms });
  const xml = renderSitemapXml(entries);

  res.set({
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  });
  res.send(xml);
});

export default r;
