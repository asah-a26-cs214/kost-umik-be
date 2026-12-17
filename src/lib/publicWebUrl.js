export const FALLBACK_PUBLIC_WEB_URL = 'https://kostumiksusi.live';

function isLocalOrigin(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

function isCloudRunOrigin(url) {
  return /^https?:\/\/[^/]+\.run\.app(\/|$)/i.test(String(url || '').trim());
}

/**
 * Memilih base URL web publik bawaan dari daftar CORS_ORIGIN saat PUBLIC_WEB_URL tidak diset:
 * 1. Prioritaskan domain kustom produksi (non-localhost dan non-*.run.app, mis. https://kostumiksusi.live).
 * 2. Fallback ke origin HTTP(S) non-localhost pertama.
 * 3. Fallback akhir ke FALLBACK_PUBLIC_WEB_URL.
 */
export function resolveDefaultPublicWebUrl(rawOrigins = []) {
  const list = Array.isArray(rawOrigins)
    ? rawOrigins.map((o) => String(o || '').trim().replace(/\/+$/, '')).filter(Boolean)
    : [];

  const customDomain = list.find(
    (origin) => /^https?:\/\//i.test(origin) && !isLocalOrigin(origin) && !isCloudRunOrigin(origin),
  );
  if (customDomain) return customDomain;

  const nonLocal = list.find((origin) => /^https?:\/\//i.test(origin) && !isLocalOrigin(origin));
  if (nonLocal) return nonLocal;

  return FALLBACK_PUBLIC_WEB_URL;
}

/**
 * Menentukan base URL web publik dari header reverse proxy (X-Forwarded-Host / X-Forwarded-Proto),
 * dengan fallback ke fallbackUrl (config.publicWebUrl).
 */
export function resolveRequestWebBaseUrl(req, fallbackUrl = FALLBACK_PUBLIC_WEB_URL) {
  const forwardedHost = typeof req?.get === 'function' ? req.get('x-forwarded-host') : '';
  if (forwardedHost && /^[A-Za-z0-9.-]+(:\d+)?$/.test(forwardedHost.trim())) {
    const proto = req.get('x-forwarded-proto') === 'http' ? 'http' : 'https';
    return `${proto}://${forwardedHost.trim()}`;
  }
  return String(fallbackUrl || FALLBACK_PUBLIC_WEB_URL).trim().replace(/\/+$/, '');
}
