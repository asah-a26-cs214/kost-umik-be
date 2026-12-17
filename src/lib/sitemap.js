// Pembangun sitemap.xml dinamis (mengikuti aturan catalog-reach R6):
// - Menyertakan halaman utama (/), /biaya-dan-aturan (saat ada FAQ terverifikasi),
//   dan setiap kamar aktif, terverifikasi, non-simulasi.
// - Tidak pernah menyertakan kamar nonaktif, draf, simulasi, atau rute /admin & /api.

export const DISALLOWED_PREFIXES = ['/admin', '/api'];

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeBaseUrl(baseUrl) {
  return String(baseUrl ?? '').trim().replace(/\/+$/, '');
}

export function toIsoLastMod(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function isDisallowedUrl(loc) {
  try {
    const pathname = new URL(loc).pathname.toLowerCase();
    return DISALLOWED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  } catch {
    return true;
  }
}

export function buildSitemapEntries({ baseUrl, hasFaq = false, rooms = null }) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) return [];

  const entries = [{ loc: `${cleanBase}/` }];

  if (hasFaq === true) {
    entries.push({ loc: `${cleanBase}/biaya-dan-aturan` });
  }

  const seenCodes = new Set();
  for (const room of rooms ?? []) {
    if (!room || typeof room.code !== 'string') continue;
    const code = room.code.trim();
    if (!code) continue;
    if (room.is_active === false) continue;
    if (room.verification_status !== undefined && room.verification_status !== 'verified') continue;
    if (room.data_source === 'simulated') continue;

    const dedupeKey = code.toLowerCase();
    if (seenCodes.has(dedupeKey)) continue;
    seenCodes.add(dedupeKey);

    const lastmod = toIsoLastMod(room.updated_at);
    entries.push({
      loc: `${cleanBase}/kamar/${encodeURIComponent(code)}`,
      ...(lastmod ? { lastmod } : {}),
    });
  }

  return entries.filter((entry) => !isDisallowedUrl(entry.loc));
}

export function renderSitemapXml(entries) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const entry of entries ?? []) {
    if (!entry?.loc) continue;
    const locTag = `<loc>${escapeXml(entry.loc)}</loc>`;
    const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
    lines.push(`  <url>${locTag}${lastmodTag}</url>`);
  }

  lines.push('</urlset>');
  return `${lines.join('\n')}\n`;
}
