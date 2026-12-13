import { config } from '../config.js';
import { HttpError } from '../errors.js';

export const SURABAYA_PROVINCES = [{ code: '35', name: 'Jawa Timur' }];

export const SURABAYA_CITIES_BY_PROVINCE = {
  35: [{ code: '3578', name: 'Kota Surabaya' }],
};

export const SURABAYA_CAMPUSES = [
  { key: 'ITS', label: 'ITS (Institut Teknologi Sepuluh Nopember)', latitude: -7.2823, longitude: 112.7949 },
  { key: 'UBAYA', label: 'UBAYA (Universitas Surabaya)', latitude: -7.3204, longitude: 112.7681 },
  { key: 'UINSA', label: 'UIN Sunan Ampel Surabaya', latitude: -7.3228, longitude: 112.7347 },
  { key: 'UK_Petra', label: 'UK Petra Surabaya', latitude: -7.3395, longitude: 112.7376 },
  { key: 'UNAIR_B', label: 'UNAIR Kampus B (Dharmawangsa)', latitude: -7.2724, longitude: 112.7586 },
  { key: 'UNAIR_C', label: 'UNAIR Kampus C (Mulyorejo)', latitude: -7.2654, longitude: 112.7852 },
  { key: 'UNESA_Ketintang', label: 'UNESA Ketintang', latitude: -7.3137, longitude: 112.7286 },
  { key: 'UPN_Veteran', label: 'UPN Veteran Jawa Timur', latitude: -7.3335, longitude: 112.7883 },
];

export const SURABAYA_SUBDISTRICTS = [
  { code: '3578-asemrowo', name: 'Asemrowo', latitude: -7.251353, longitude: 112.714269, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 5.45, sample_count: 29 },
  { code: '3578-benowo', name: 'Benowo', latitude: -7.250521, longitude: 112.644215, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 11.66, sample_count: 64 },
  { code: '3578-bubutan', name: 'Bubutan', latitude: -7.249991, longitude: 112.724368, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 4.55, sample_count: 91 },
  { code: '3578-bulak', name: 'Bulak', latitude: -7.233219, longitude: 112.783622, nearest_campus: 'UNAIR_C', dist_nearest_campus_km: 3.95, sample_count: 25 },
  { code: '3578-dukuh_pakis', name: 'Dukuh Pakis', latitude: -7.28419, longitude: 112.711213, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 3.65, sample_count: 380 },
  { code: '3578-gayungan', name: 'Gayungan', latitude: -7.333542, longitude: 112.726994, nearest_campus: 'UK_Petra', dist_nearest_campus_km: 0.64, sample_count: 306 },
  { code: '3578-genteng', name: 'Genteng', latitude: -7.256656, longitude: 112.742866, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 2.57, sample_count: 105 },
  { code: '3578-gubeng', name: 'Gubeng', latitude: -7.275016, longitude: 112.759307, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 0.87, sample_count: 1224 },
  { code: '3578-gunung_anyar', name: 'Gunung Anyar', latitude: -7.336915, longitude: 112.793453, nearest_campus: 'UPN_Veteran', dist_nearest_campus_km: 1.21, sample_count: 328 },
  { code: '3578-jambangan', name: 'Jambangan', latitude: -7.319307, longitude: 112.715274, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 1.59, sample_count: 193 },
  { code: '3578-karang_pilang', name: 'Karang Pilang', latitude: -7.325046, longitude: 112.70615, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 2.74, sample_count: 122 },
  { code: '3578-kenjeran', name: 'Kenjeran', latitude: -7.225091, longitude: 112.770112, nearest_campus: 'UNAIR_C', dist_nearest_campus_km: 5.05, sample_count: 64 },
  { code: '3578-krembangan', name: 'Krembangan', latitude: -7.237764, longitude: 112.727967, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 5.3, sample_count: 143 },
  { code: '3578-lakarsantri', name: 'Lakarsantri', latitude: -7.30505, longitude: 112.664921, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 6.92, sample_count: 229 },
  { code: '3578-mulyorejo', name: 'Mulyorejo', latitude: -7.2679, longitude: 112.790813, nearest_campus: 'UNAIR_C', dist_nearest_campus_km: 1.25, sample_count: 553 },
  { code: '3578-pabean_cantian', name: 'Pabean Cantian', latitude: -7.216517, longitude: 112.733117, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 6.98, sample_count: 53 },
  { code: '3578-pakal', name: 'Pakal', latitude: -7.239373, longitude: 112.61863, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 14.47, sample_count: 46 },
  { code: '3578-rungkut', name: 'Rungkut', latitude: -7.323443, longitude: 112.786858, nearest_campus: 'UPN_Veteran', dist_nearest_campus_km: 1.08, sample_count: 890 },
  { code: '3578-sambikerep', name: 'Sambikerep', latitude: -7.277871, longitude: 112.652668, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 9.2, sample_count: 260 },
  { code: '3578-sawahan', name: 'Sawahan', latitude: -7.274817, longitude: 112.720976, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 3.69, sample_count: 429 },
  { code: '3578-semampir', name: 'Semampir', latitude: -7.219005, longitude: 112.752455, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 6.09, sample_count: 16 },
  { code: '3578-simokerto', name: 'Simokerto', latitude: -7.244072, longitude: 112.756045, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 3.29, sample_count: 55 },
  { code: '3578-sukolilo', name: 'Sukolilo', latitude: -7.292167, longitude: 112.78781, nearest_campus: 'ITS', dist_nearest_campus_km: 1.74, sample_count: 1269 },
  { code: '3578-sukomanunggal', name: 'Sukomanunggal', latitude: -7.268681, longitude: 112.702705, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 5.34, sample_count: 157 },
  { code: '3578-tambaksari', name: 'Tambaksari', latitude: -7.256197, longitude: 112.767599, nearest_campus: 'UNAIR_C', dist_nearest_campus_km: 1.95, sample_count: 439 },
  { code: '3578-tandes', name: 'Tandes', latitude: -7.262592, longitude: 112.673783, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 8.14, sample_count: 99 },
  { code: '3578-tegalsari', name: 'Tegalsari', latitude: -7.271385, longitude: 112.734833, nearest_campus: 'UNAIR_B', dist_nearest_campus_km: 2.67, sample_count: 284 },
  { code: '3578-tenggilis_mejoyo', name: 'Tenggilis Mejoyo', latitude: -7.323015, longitude: 112.751833, nearest_campus: 'UBAYA', dist_nearest_campus_km: 1.16, sample_count: 295 },
  { code: '3578-wiyung', name: 'Wiyung', latitude: -7.311249, longitude: 112.685, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 4.73, sample_count: 245 },
  { code: '3578-wonocolo', name: 'Wonocolo', latitude: -7.325599, longitude: 112.739085, nearest_campus: 'UK_Petra', dist_nearest_campus_km: 0.72, sample_count: 477 },
  { code: '3578-wonokromo', name: 'Wonokromo', latitude: -7.301742, longitude: 112.740726, nearest_campus: 'UNESA_Ketintang', dist_nearest_campus_km: 2.17, sample_count: 506 },
];

const GRADIO_STATIC_OPTIONS = {
  default_region: {
    province_code: '35',
    province: 'Jawa Timur',
    city_code: '3578',
    city: 'Kota Surabaya',
    subdistrict: 'Rungkut',
    subdistrict_code: '3578-rungkut',
    nearest_campus: 'UPN_Veteran',
    dist_nearest_campus_km: 1.08,
    gender_label: 'putra',
    source: 'catalog:rungkut',
  },
  regions: {
    provinces: SURABAYA_PROVINCES,
    cities_by_province: SURABAYA_CITIES_BY_PROVINCE,
    subdistricts_by_city: { 3578: SURABAYA_SUBDISTRICTS },
    villages_available: false,
    villages_note:
      'Tingkat Kelurahan/Desa belum tersedia di database maupun dataset training Surabaya (31 kecamatan valid).',
  },
  campuses: SURABAYA_CAMPUSES,
  genders: [
    { value: 'putra', label: 'Putra' },
    { value: 'putri', label: 'Putri' },
    { value: 'campur', label: 'Campur' },
  ],
  electricity_options: [
    { value: 'termasuk', label: 'Termasuk harga sewa' },
    { value: 'tidak', label: 'Tidak termasuk (bayar terpisah)' },
    { value: 'tidak_diketahui', label: 'Tidak diketahui' },
  ],
  kost_types: [
    { value: 'standar', label: 'Standar' },
    { value: 'ekonomi', label: 'Ekonomi' },
    { value: 'executive', label: 'Executive' },
    { value: 'premium', label: 'Premium' },
    { value: 'vip', label: 'VIP' },
    { value: 'non_ac', label: 'Non-AC' },
    { value: 'other', label: 'Lainnya' },
    { value: 'unknown', label: 'Tidak diketahui' },
  ],
  facility_groups: {
    room: {
      title: 'Fasilitas Kamar',
      items: [
        { key: 'fac_room_ac', label: 'AC', default_checked: true },
        { key: 'fac_room_kasur', label: 'Kasur', default_checked: true },
        { key: 'fac_room_lemari_storage', label: 'Lemari / Storage', default_checked: true },
        { key: 'fac_room_meja', label: 'Meja belajar / kerja', default_checked: true },
        { key: 'fac_room_kursi', label: 'Kursi', default_checked: false },
        { key: 'fac_room_kipas_angin', label: 'Kipas angin', default_checked: false },
        { key: 'fac_room_wifi', label: 'Wi-Fi dalam kamar', default_checked: false },
        { key: 'fac_room_tv', label: 'TV kamar', default_checked: false },
        { key: 'fac_room_kulkas', label: 'Kulkas pribadi', default_checked: false },
        { key: 'fac_room_dispenser', label: 'Dispenser kamar', default_checked: false },
        { key: 'fac_room_water_heater', label: 'Water heater kamar', default_checked: false },
        { key: 'fac_room_bantal', label: 'Bantal', default_checked: false },
        { key: 'fac_room_guling', label: 'Guling', default_checked: false },
        { key: 'fac_room_cermin', label: 'Cermin', default_checked: false },
        { key: 'fac_room_jendela', label: 'Jendela', default_checked: false },
        { key: 'fac_room_ventilasi', label: 'Ventilasi', default_checked: false },
        { key: 'fac_room_meja_rias', label: 'Meja rias', default_checked: false },
        { key: 'fac_room_meja_makan', label: 'Meja makan', default_checked: false },
        { key: 'fac_room_sofa', label: 'Sofa', default_checked: false },
        { key: 'fac_room_wastafel', label: 'Wastafel kamar', default_checked: false },
        { key: 'fac_room_dapur_pribadi', label: 'Dapur pribadi', default_checked: false },
        { key: 'fac_room_microwave', label: 'Microwave', default_checked: false },
        { key: 'fac_room_cleaning_service', label: 'Cleaning service', default_checked: false },
      ],
    },
    bath: {
      title: 'Fasilitas Kamar Mandi',
      items: [
        { key: 'fac_bath_k_mandi_dalam', label: 'Kamar mandi dalam', default_checked: true },
        { key: 'fac_bath_k_mandi_luar', label: 'Kamar mandi luar', default_checked: false },
        { key: 'fac_bath_air_panas', label: 'Air panas (kamar mandi)', default_checked: false },
        { key: 'fac_bath_shower', label: 'Shower', default_checked: false },
        { key: 'fac_bath_kloset_duduk', label: 'Kloset duduk', default_checked: false },
        { key: 'fac_bath_kloset_jongkok', label: 'Kloset jongkok', default_checked: false },
        { key: 'fac_bath_wastafel', label: 'Wastafel kamar mandi', default_checked: false },
        { key: 'fac_bath_bak_mandi', label: 'Bak mandi', default_checked: false },
        { key: 'fac_bath_ember_mandi', label: 'Ember mandi', default_checked: false },
        { key: 'fac_bath_bathtub', label: 'Bathtub', default_checked: false },
      ],
    },
    park: {
      title: 'Area Parkir',
      items: [
        { key: 'fac_park_parkir_motor', label: 'Parkir motor', default_checked: true },
        { key: 'fac_park_parkir_mobil', label: 'Parkir mobil', default_checked: false },
        { key: 'fac_park_parkir_sepeda', label: 'Parkir sepeda', default_checked: false },
      ],
    },
    share: {
      title: 'Fasilitas Bersama & Keamanan',
      items: [
        { key: 'fac_share_wifi', label: 'Wi-Fi bersama', default_checked: true },
        { key: 'fac_share_cctv', label: 'CCTV', default_checked: true },
        { key: 'fac_share_kunci_gerbang', label: 'Kunci gerbang penghuni', default_checked: true },
        { key: 'fac_share_dapur', label: 'Dapur bersama', default_checked: false },
        { key: 'fac_share_kompor', label: 'Kompor bersama', default_checked: false },
        { key: 'fac_share_kulkas', label: 'Kulkas bersama', default_checked: false },
        { key: 'fac_share_dispenser', label: 'Dispenser bersama', default_checked: false },
        { key: 'fac_share_rice_cooker', label: 'Rice cooker bersama', default_checked: false },
        { key: 'fac_share_r_cuci', label: 'Ruang cuci', default_checked: false },
        { key: 'fac_share_r_jemur', label: 'Ruang jemur', default_checked: false },
        { key: 'fac_share_mesin_cuci', label: 'Mesin cuci', default_checked: false },
        { key: 'fac_share_laundry', label: 'Layanan laundry', default_checked: false },
        { key: 'fac_share_r_tamu', label: 'Ruang tamu bersama', default_checked: false },
        { key: 'fac_share_r_santai', label: 'Ruang santai', default_checked: false },
        { key: 'fac_share_r_keluarga', label: 'Ruang keluarga', default_checked: false },
        { key: 'fac_share_r_makan', label: 'Ruang makan', default_checked: false },
        { key: 'fac_share_tv', label: 'TV bersama', default_checked: false },
        { key: 'fac_share_meja_umum', label: 'Meja umum', default_checked: false },
        { key: 'fac_share_mushola', label: 'Mushola', default_checked: false },
        { key: 'fac_share_taman', label: 'Taman', default_checked: false },
        { key: 'fac_share_balcon', label: 'Balkon', default_checked: false },
        { key: 'fac_share_rooftop', label: 'Rooftop', default_checked: false },
        { key: 'fac_share_gazebo', label: 'Gazebo', default_checked: false },
        { key: 'fac_share_joglo', label: 'Joglo', default_checked: false },
        { key: 'fac_share_penjaga_kos', label: 'Penjaga kos', default_checked: false },
        { key: 'fac_share_pengurus_kos', label: 'Pengurus kos', default_checked: false },
        { key: 'fac_share_kartu_akses_masuk', label: 'Kartu akses masuk', default_checked: false },
        { key: 'fac_share_duplikat_gerbang_kos', label: 'Duplikat gerbang kos', default_checked: false },
        { key: 'fac_share_locker', label: 'Loker', default_checked: false },
        { key: 'fac_share_air_jernih', label: 'Air jernih', default_checked: false },
        { key: 'fac_share_bebas_banjir', label: 'Bebas banjir', default_checked: false },
        { key: 'fac_share_jual_makanan', label: 'Penjual makanan di area kos', default_checked: false },
        { key: 'fac_share_k_mandi_luar', label: 'Kamar mandi luar bersama', default_checked: false },
      ],
    },
    near: {
      title: 'Lingkungan & Akses Sekitar',
      description:
        'Seluruh 8 indikator sekitar masuk langsung sebagai fitur biner `fac_near_*` dan `near_facility_count`.',
      items: [
        { key: 'fac_near_mini_market_warung_kelontong', label: 'Dekat minimarket / warung kelontong' },
        { key: 'fac_near_warung_makan_rumah_makan', label: 'Dekat warung / rumah makan' },
        { key: 'fac_near_kampus_sekolah', label: 'Dekat kampus / sekolah' },
        { key: 'fac_near_masjid', label: 'Dekat masjid / tempat ibadah' },
        { key: 'fac_near_atm_bank', label: 'Dekat ATM / bank' },
        { key: 'fac_near_apotek_klinik', label: 'Dekat apotek / klinik' },
        { key: 'fac_near_halte_bus_pos_ojek', label: 'Dekat halte bus / pos ojek' },
        { key: 'fac_near_pusat_belanja_mall', label: 'Dekat pusat belanja / mall' },
      ],
    },
  },
  model_feature_count: 102,
  unsupported_fields_requiring_retraining: [
    {
      field: 'kelurahan_desa',
      reason:
        'Data tingkat Kelurahan/Desa belum tersedia di database maupun dataset training pasar Surabaya (granulasi tertinggi saat ini adalah 31 Kecamatan di Kota Surabaya).',
    },
    {
      field: 'listing_density_1km',
      reason:
        'Fitur kepadatan iklan radius 1 km dari model v4 `asah-capstone-kost` belum termasuk dalam pipeline di repo ini.',
    },
  ],
};

export function isGradioUrl(url = config.fastapiUrl) {
  return /\.hf\.space$/i.test(String(url || '').trim());
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Menyesuaikan wilayah default prediksi harga dengan lokasi aktual kost di database
 * (`property_settings`), tanpa mengasumsikan nilai fiktif.
 */
export function resolveDefaultRegionFromProperty(aiDefaultRegion, property, subdistricts = SURABAYA_SUBDISTRICTS) {
  const base = { ...(aiDefaultRegion || GRADIO_STATIC_OPTIONS.default_region) };
  if (!property) return base;

  const address = String(property.address || '').toLowerCase();
  const sortedByLen = [...subdistricts].sort((a, b) => b.name.length - a.name.length);
  let matched = sortedByLen.find((item) => address.includes(item.name.toLowerCase()));

  if (!matched && Number.isFinite(Number(property.latitude)) && Number.isFinite(Number(property.longitude))) {
    const lat = Number(property.latitude);
    const lon = Number(property.longitude);
    let best = null;
    let bestDist = Infinity;
    for (const item of subdistricts) {
      const dist = haversineKm(lat, lon, item.latitude, item.longitude);
      if (dist < bestDist) {
        bestDist = dist;
        best = item;
      }
    }
    if (best && bestDist <= 15) {
      matched = best;
    }
  }

  if (!matched) {
    return {
      ...base,
      property_name: property.name || null,
      property_address: property.address || null,
    };
  }

  return {
    ...base,
    subdistrict: matched.name,
    subdistrict_code: matched.code,
    nearest_campus: matched.nearest_campus,
    dist_nearest_campus_km: matched.dist_nearest_campus_km,
    source: 'database:property_settings',
    property_name: property.name || null,
    property_address: property.address || null,
  };
}

function buildHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (config.aiInternalKey) {
    headers['X-Internal-Key'] = config.aiInternalKey;
  }
  return headers;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = config.aiTimeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFastApiJson(path, options = {}, timeoutMs = config.aiTimeoutMs) {
  if (!config.fastapiUrl) {
    throw new HttpError(503, 'Layanan AI belum dikonfigurasi (FASTAPI_URL kosong).');
  }
  let response;
  try {
    response = await fetchWithTimeout(
      `${config.fastapiUrl}${path}`,
      {
        ...options,
        headers: buildHeaders(options.headers),
      },
      timeoutMs,
    );
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    console.error('[aiClient] network error:', err?.message || err);
    throw new HttpError(503, isTimeout ? 'Layanan AI timeout.' : 'Layanan AI sedang tidak dapat dihubungi.');
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok || body?.success === false) {
    const msg = body?.error?.message || `Layanan AI merespons HTTP ${response.status}`;
    const status = response.status >= 400 && response.status < 600 ? response.status : 502;
    throw new HttpError(status, msg, body?.error?.details);
  }

  return body?.data ?? body;
}

async function callGradioEndpoint(fnName, data, timeoutMs = Math.max(config.aiTimeoutMs, 15000)) {
  const baseUrl = config.fastapiUrl;
  const postRes = await fetchWithTimeout(
    `${baseUrl}/gradio_api/call/${fnName}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    },
    timeoutMs,
  );
  if (!postRes.ok) {
    throw new HttpError(502, `Gradio Space merespons HTTP ${postRes.status}`);
  }
  const { event_id: eventId } = await postRes.json();
  if (!eventId) {
    throw new HttpError(502, 'Gradio Space tidak mengembalikan event_id.');
  }

  const sseRes = await fetchWithTimeout(
    `${baseUrl}/gradio_api/call/${fnName}/${eventId}`,
    { method: 'GET' },
    timeoutMs,
  );
  if (!sseRes.ok) {
    throw new HttpError(502, `Gradio SSE merespons HTTP ${sseRes.status}`);
  }
  const sseText = await sseRes.text();
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';
  for (const line of lines) {
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith('data:') && currentEvent === 'complete') {
      return JSON.parse(line.slice(5).trim());
    } else if (line.startsWith('data:') && currentEvent === 'error') {
      throw new HttpError(502, `Gradio error: ${line.slice(5).trim()}`);
    }
  }
  throw new HttpError(502, 'Gradio SSE tidak mengembalikan event complete.');
}

function parseRupiahNumber(text) {
  const digits = String(text || '').replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export async function getAiPriceOptions() {
  if (!config.fastapiUrl) {
    throw new HttpError(503, 'Layanan AI belum dikonfigurasi (FASTAPI_URL kosong).');
  }
  if (isGradioUrl()) {
    return structuredClone(GRADIO_STATIC_OPTIONS);
  }
  return fetchFastApiJson('/api/v1/price-options', { method: 'GET' });
}

export async function predictAiPrice(payload) {
  if (!config.fastapiUrl) {
    throw new HttpError(503, 'Layanan AI belum dikonfigurasi (FASTAPI_URL kosong).');
  }
  if (!isGradioUrl()) {
    return fetchFastApiJson('/api/v1/predict-price', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  const output = await callGradioEndpoint('estimate_room_price', [
    payload.subdistrict,
    payload.nearest_campus || 'UPN_Veteran',
    Number(payload.dist_nearest_campus_km ?? 1.08),
    Number(payload.size_m2 ?? 12),
    payload.gender_label || 'putra',
    payload.electricity_included || 'termasuk',
    Boolean(payload.has_ac ?? true),
    Boolean(payload.has_private_bathroom ?? true),
    Boolean(payload.has_wifi ?? true),
    Boolean(payload.has_hot_water ?? false),
    Boolean(payload.has_car_parking ?? false),
    Boolean(payload.is_furnished ?? true),
  ]);

  const summary = String(output?.[0] || '');
  const detail = typeof output?.[1] === 'string' ? JSON.parse(output[1]) : output?.[1] || {};
  const priceMatch = summary.match(/Perkiraan Harga Pasar:\s*\*\*Rp([\d.]+)/i);
  const rangeMatch = summary.match(/Rentang wajar.*?:\*\*\s*Rp([\d.]+)\s*[–-]\s*Rp([\d.]+)/i);
  const modelMatch = summary.match(/Model:\*\*\s*`([^`]+)`/i);

  return {
    predicted_price: priceMatch ? parseRupiahNumber(priceMatch[1]) : 0,
    currency: 'IDR',
    range: {
      low: rangeMatch ? parseRupiahNumber(rangeMatch[1]) : 0,
      high: rangeMatch ? parseRupiahNumber(rangeMatch[2]) : 0,
    },
    model_version: modelMatch?.[1] || 'price-ensemble-v2',
    feature_contributions: Array.isArray(detail.feature_contributions) ? detail.feature_contributions : [],
    disclaimer: 'Estimasi harga pasar berdasarkan model regresi AI pada Hugging Face Space.',
    resolved_region: detail.resolved_region || null,
    active_feature_count: detail.active_feature_count ?? null,
    assumed_absent_count: detail.assumed_absent_count ?? null,
  };
}

export async function callAiChat({ message, history = [], session_id = null, context = null, mode = 'rag' }) {
  if (!config.fastapiUrl) {
    throw new HttpError(503, 'Layanan AI belum dikonfigurasi (FASTAPI_URL kosong).');
  }
  if (isGradioUrl()) {
    const output = await callGradioEndpoint(
      'chat_api',
      [message, JSON.stringify(history.slice(-12))],
      Math.max(config.chatTimeoutMs, 15000),
    );
    const payload = typeof output?.[0] === 'string' ? JSON.parse(output[0]) : output?.[0] || {};
    return {
      reply: String(payload.reply || ''),
      intent: String(payload.intent || 'rag'),
      confidence: Number(payload.confidence ?? 0.8),
      sources: Array.isArray(payload.sources) ? payload.sources : [],
      fallback: Boolean(payload.fallback),
      mode: String(payload.mode || 'rag'),
      latency_ms: 0,
      request_id: 'gradio',
    };
  }

  const roomCode =
    context?.room_code && /^[AB](?:[1-9]|1[0-2])$/i.test(String(context.room_code))
      ? { room_code: String(context.room_code).toUpperCase() }
      : null;

  const body = {
    session_id: session_id || undefined,
    message,
    history: history.slice(-12),
    context: roomCode,
    mode,
  };

  return fetchFastApiJson(
    '/api/v1/chat',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    config.chatTimeoutMs,
  );
}
