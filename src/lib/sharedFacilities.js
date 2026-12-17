// Pemisahan fasilitas bersama (profil kost untuk semua penghuni) dari fasilitas kamar.
// Acuan: fasilitas bersama seperti Dapur bersama, Listrik, Parkir motor, WiFi bukan fasilitas kamar
// dan chatbot menjawabnya sebagai fasilitas untuk semua penghuni, tanpa daftar kode kamar.

const SHARED_FACILITY_NAME_PATTERNS = [
  /^dapur(?:\s+bersama|\s+umum)?$/i,
  /^listrik(?:\s+termasuk.*)?$/i,
  /^parkir(?:\s+motor|\s+mobil|\s+sepeda)?$/i,
  /^wi-?fi(?:\s+bersama|\s+umum|\s+gratis)?$/i,
  /^internet(?:\s+bersama|\s+umum)?$/i,
  /^cctv$/i,
  /^kunci\s+gerbang(?:\s+untuk\s+penghuni)?$/i,
  /^(?:ruang\s+)?jemur(?:an)?(?:\s+bersama)?$/i,
  /^ruang\s+tamu(?:\s+bersama)?$/i,
  /^dispenser(?:\s+bersama)?$/i,
  /^ruang\s+cuci(?:\s+bersama)?$/i,
  /^tv\s+bersama$/i,
  /^kulkas\s+bersama$/i,
  /^mesin\s+cuci\s+bersama$/i,
];

const SHARED_QUERY_ALIASES = [
  {
    key: 'wifi',
    label: 'WiFi',
    queryRe: /\b(wi-?fi|internet)\b/i,
    propertyRe: /wi-?fi|internet/i,
  },
  {
    key: 'parkir_motor',
    label: 'Parkir motor',
    queryRe: /\b(parkir\s*motor|parkiran\s*motor)\b/i,
    propertyRe: /parkir\s*motor/i,
  },
  {
    key: 'parkir_mobil',
    label: 'Parkir mobil',
    queryRe: /\b(parkir\s*mobil|parkiran\s*mobil)\b/i,
    propertyRe: /parkir\s*mobil/i,
  },
  {
    key: 'parkir',
    label: 'Parkir',
    queryRe: /\b(parkir|parkiran)\b/i,
    propertyRe: /parkir/i,
    skipIfAnyKey: ['parkir_motor', 'parkir_mobil'],
  },
  {
    key: 'dapur',
    label: 'Dapur bersama',
    queryRe: /\b(dapur(?:\s*bersama)?|bisa\s+masak|tempat\s+masak)\b/i,
    propertyRe: /dapur/i,
  },
  {
    key: 'cctv',
    label: 'CCTV',
    queryRe: /\bcctv\b/i,
    propertyRe: /cctv/i,
  },
  {
    key: 'jemuran',
    label: 'Ruang jemur',
    queryRe: /\b(jemuran|ruang\s*jemur|tempat\s*jemur)\b/i,
    propertyRe: /jemur/i,
  },
  {
    key: 'dispenser',
    label: 'Dispenser bersama',
    queryRe: /\bdispenser\b/i,
    propertyRe: /dispenser/i,
  },
  {
    key: 'ruang_cuci',
    label: 'Ruang cuci',
    queryRe: /\b(ruang\s*cuci|tempat\s*cuci|mesin\s*cuci)\b/i,
    propertyRe: /cuci|laundry/i,
  },
  {
    key: 'ruang_tamu',
    label: 'Ruang tamu bersama',
    queryRe: /\bruang\s*tamu\b/i,
    propertyRe: /ruang\s*tamu/i,
  },
  {
    key: 'kunci_gerbang',
    label: 'Kunci gerbang untuk penghuni',
    queryRe: /\bkunci\s*gerbang\b/i,
    propertyRe: /gerbang/i,
  },
];

const SHARED_OVERVIEW_RE =
  /\b(fasilitas\s+(?:bersama|umum|kost|kos)|ada\s+fasilitas\s+(?:bersama|umum))\b/i;

export function getFacilityLabel(facility) {
  if (typeof facility === 'string') return facility.trim();
  if (facility && typeof facility.name === 'string') return facility.name.trim();
  return '';
}

export function isSharedFacilityName(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return SHARED_FACILITY_NAME_PATTERNS.some((pattern) => pattern.test(clean));
}

export function isSharedFacility(facility) {
  if (!facility) return false;
  if (typeof facility === 'object' && facility.scope === 'shared') return true;
  return isSharedFacilityName(getFacilityLabel(facility));
}

/**
 * Menyaring daftar fasilitas kamar agar tidak memuat fasilitas bersama.
 * Jika item berupa objek dari DB, field internal `scope` tidak perlu diekspos ke klien.
 */
export function filterRoomOnlyFacilities(facilities = []) {
  if (!Array.isArray(facilities)) return [];
  const out = [];
  for (const item of facilities) {
    if (!item || isSharedFacility(item)) continue;
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) out.push(trimmed);
      continue;
    }
    const name = getFacilityLabel(item);
    if (!name) continue;
    const clean = { id: item.id, name, icon: item.icon ?? null };
    out.push(clean);
  }
  return out;
}

/**
 * Mengembalikan daftar rapi fasilitas bersama dari profil kost untuk semua penghuni.
 */
export function buildPublicSharedFacilityList(property = null) {
  const raw = Array.isArray(property?.shared_facilities) ? property.shared_facilities : [];
  const seen = new Set();
  const list = [];

  for (const item of raw) {
    const label = String(item || '').trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(label);
  }

  if (
    property?.electricity_included === 'termasuk' &&
    !list.some((label) => /listrik/i.test(label))
  ) {
    list.push('Listrik termasuk harga kamar');
  }

  return list;
}

/**
 * Mendeteksi pertanyaan chatbot terkait fasilitas bersama / fasilitas umum kost.
 */
export function detectSharedFacilityQuery(cleanText, property = null) {
  const text = String(cleanText || '').trim().toLowerCase();
  const sharedList = buildPublicSharedFacilityList(property);
  const asksOverview = SHARED_OVERVIEW_RE.test(text);

  const matchedKeys = new Set();
  const asked = [];

  for (const alias of SHARED_QUERY_ALIASES) {
    if (alias.skipIfAnyKey?.some((k) => matchedKeys.has(k))) continue;
    if (!alias.queryRe.test(text)) continue;
    matchedKeys.add(alias.key);
    const propertyMatch = sharedList.find((item) => alias.propertyRe.test(item)) || null;
    asked.push({
      key: alias.key,
      label: propertyMatch || alias.label,
      availableInProperty: Boolean(propertyMatch),
    });
  }

  // Tangkap juga nama fasilitas bersama kustom yang persis tercantum di property.shared_facilities
  for (const item of sharedList) {
    const lower = item.toLowerCase();
    if (lower.includes('listrik')) continue;
    if (!text.includes(lower)) continue;
    if (asked.some((entry) => entry.label.toLowerCase() === lower)) continue;
    asked.push({
      key: `custom:${lower}`,
      label: item,
      availableInProperty: true,
    });
  }

  return {
    asksOverview,
    asked,
    sharedList,
  };
}
