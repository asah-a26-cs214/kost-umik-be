// Allow-list tertutup sumber lalu lintas promosi dan metrik harian katalog (nol data pribadi).

export const TRAFFIC_SOURCES = ['poster', 'bagikan', 'tautan', 'langsung'];

export const TRAFFIC_SOURCE_LABELS = {
  poster: 'Poster QR',
  bagikan: 'Teks bagikan',
  tautan: 'Tautan dibagikan pengunjung',
  langsung: 'Langsung',
};

export const TRACKED_PAGES = ['katalog', 'kamar', 'biaya_dan_aturan'];

export const FILTER_USAGE_KEYS = ['ac', 'kmd', 'rumah', 'tersedia'];

export const FILTER_USAGE_LABELS = {
  ac: 'AC / Non-AC',
  kmd: 'Kamar mandi dalam',
  rumah: 'Rumah depan / belakang',
  tersedia: 'Hanya tersedia',
};

export function normalizeTrafficSource(value) {
  if (typeof value === 'string' && TRAFFIC_SOURCES.includes(value)) {
    return value;
  }
  return 'langsung';
}

export function buildVisitMetricKeys({ source, page, filters = [] }) {
  const keys = new Set();
  const safeSource = normalizeTrafficSource(source);
  if (page && TRACKED_PAGES.includes(page)) {
    keys.add(`visit_${safeSource}`);
    keys.add(`page_${page}`);
  }
  if (Array.isArray(filters)) {
    for (const key of filters) {
      if (FILTER_USAGE_KEYS.includes(key)) {
        keys.add(`filter_${key}`);
      }
    }
  }
  return [...keys];
}
