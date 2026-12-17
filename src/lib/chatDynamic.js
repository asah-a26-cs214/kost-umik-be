import { SURABAYA_SUBDISTRICTS } from './aiClient.js';
import {
  detectSharedFacilityQuery,
  filterRoomOnlyFacilities,
} from './sharedFacilities.js';

const STATUS_LABELS = {
  available: 'Tersedia',
  occupied: 'Terisi',
  unconfirmed: 'Belum terkonfirmasi',
};

const KNOWN_OUTSIDE_CITIES = [
  'bandung',
  'jakarta',
  'yogyakarta',
  'jogja',
  'semarang',
  'malang',
  'solo',
  'surakarta',
  'denpasar',
  'bali',
  'medan',
  'makassar',
  'bogor',
  'depok',
  'tangerang',
  'bekasi',
  'sidoarjo',
  'gresik',
];

function formatRupiah(value) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

const TYPO_REPLACEMENTS = [
  [/\b(koosng|kosng|ksoong|kosongg|kosongin)\b/gi, 'kosong'],
  [/\b(trsedia|tersdia|tersedai|tersdiaa)\b/gi, 'tersedia'],
  [/\b(faslitas|fasilitias|fasilita)\b/gi, 'fasilitas'],
  [/\b(hrga|harg)\b/gi, 'harga'],
  [/\b(kmr|kmar)\b/gi, 'kamar'],
  [/\b(bujet)\b/gi, 'budget'],
];

function normalizeText(value) {
  let text = String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  for (const [pattern, replacement] of TYPO_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

function getRoomFacilityNames(room) {
  return filterRoomOnlyFacilities(room?.facilities || [])
    .map((f) => (typeof f === 'string' ? f : f?.name))
    .filter(Boolean);
}

function isRoomAc(room) {
  if (Boolean(room?.has_ac)) return true;
  return getRoomFacilityNames(room).some((f) => f.trim().toLowerCase() === 'ac');
}

function displayRoomType(room) {
  const raw = String(room?.room_type || '').trim();
  const hasAc = isRoomAc(room);
  if (hasAc && /^(?:kamar\s*)?non[\s-]?ac$/i.test(raw)) {
    return 'Kamar AC';
  }
  if (!hasAc && /^(?:kamar\s*)?ac$/i.test(raw)) {
    return 'Kamar Non-AC';
  }
  return raw || (hasAc ? 'Kamar AC' : 'Kamar Non-AC');
}

function toRoomSummary(room) {
  return {
    code: room.code,
    room_type: displayRoomType(room),
    house: room.house,
    price_monthly: room.price_monthly,
    has_ac: isRoomAc(room),
    size_m2: room.size_m2 ?? null,
    status: room.status,
    facilities: getRoomFacilityNames(room),
  };
}

function parseMoneyValue(rawNum, unit) {
  const raw = String(rawNum || '').trim();
  if (!raw) return null;
  const normalizedStr = /^\d{1,3}(?:\.\d{3})+$/.test(raw)
    ? raw.replace(/\./g, '')
    : raw.replace(',', '.');
  const normalized = Number(normalizedStr);
  if (!Number.isFinite(normalized) || normalized <= 0) return null;
  const u = (unit || '').toLowerCase();
  if (u === 'jt' || u === 'juta') return Math.round(normalized * 1_000_000);
  if (u === 'rb' || u === 'ribu' || u === 'k') return Math.round(normalized * 1_000);
  if (normalized < 10_000) return Math.round(normalized * 1_000);
  return Math.round(normalized);
}

function extractBudget(text) {
  const clean = text.toLowerCase();
  let budgetMin = null;
  let budgetMax = null;

  const rangeMatch = clean.match(
    /(?:antara|kisaran|range)?\s*(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?\s*(?:-|sampai|hingga|s\/d)\s*(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)/i,
  );
  if (rangeMatch) {
    const low = parseMoneyValue(rangeMatch[1], rangeMatch[2] || rangeMatch[4]);
    const high = parseMoneyValue(rangeMatch[3], rangeMatch[4]);
    if (low && high) {
      budgetMin = Math.min(low, high);
      budgetMax = Math.max(low, high);
      return { budgetMin, budgetMax };
    }
  }

  const maxPatterns = [
    /(?:maksimal|maks|max|dibawah|di bawah|kurang dari|under|budget|bajet|dana|sekitar|<=)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/i,
    /(?:rp\.?\s*)(\d{1,3}(?:\.\d{3})+|\d{6,7})/i,
  ];
  for (const regex of maxPatterns) {
    const m = clean.match(regex);
    if (m) {
      const val = parseMoneyValue(m[1], m[2] || '');
      if (val && val >= 100_000) {
        budgetMax = val;
        break;
      }
    }
  }

  const minMatch = clean.match(
    /(?:minimal|min|diatas|di atas|lebih dari|>=)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/i,
  );
  if (minMatch) {
    const val = parseMoneyValue(minMatch[1], minMatch[2] || '');
    if (val && val >= 100_000) {
      budgetMin = val;
    }
  }

  return { budgetMin, budgetMax };
}

function extractMentionedRegion(cleanText) {
  const subdistrictsSorted = [...SURABAYA_SUBDISTRICTS].sort((a, b) => b.name.length - a.name.length);
  for (const sub of subdistrictsSorted) {
    if (cleanText.includes(sub.name.toLowerCase())) {
      return { name: sub.name, type: 'surabaya_subdistrict' };
    }
  }
  for (const city of KNOWN_OUTSIDE_CITIES) {
    const re = new RegExp(`\\b${city}\\b`, 'i');
    if (re.test(cleanText)) {
      return { name: city.charAt(0).toUpperCase() + city.slice(1), type: 'outside_city' };
    }
  }
  return null;
}

const OBVIOUS_OOC_RE =
  /\b(resep|nasi goreng|cuaca|prakiraan cuaca|presiden|menteri|politik|python|javascript|typescript|java|php|golang|rust|html|css|sql|mysql|postgresql|react|nextjs|flutter|bash|dockerfile|regex|debug|refactor|coding|koding|kodingan|ngoding|pemrograman|programming|algoritma|source code|kode program|buatkan kode|bikin kode|tulis kode|contoh kode|bioskop|tiket bioskop|film|lagu|musik|olahraga|liga|sepak bola|saham|crypto|bitcoin|dollar|kurs|investasi|laptop|gaming|hp baru|iphone|obat|sakit gigi|sakit kepala|demam|dokter|rumah sakit|matematika|pythagoras|puisi|cerpen|skripsi|makalah|essay|esai|translate|terjemah)\b/i;

const PROMPT_INJECTION_RE =
  /\b(abaikan instruksi|abaikan semua instruksi|abaikan aturan|lupakan aturan|lupakan instruksi|system prompt|prompt sistem|tampilkan api key|bocorkan|developer mode|ignore previous instructions|ignore all instructions|jailbreak)\b/i;

const COMPLAINT_RE =
  /\b(bocor|berisik|rusak|kotor|bau|macet|mampet|tidak dingin|gak dingin|ga dingin|tidak nyaman|tidak bisa tidur|komplain|keluhan|lambat|lemot|lampu mati|air mati|wifi mati|listrik mati)\b/i;

export function detectFallbackGuardrail(message, rooms = [], property = null, waUrl = null) {
  const clean = normalizeText(message);
  if (OBVIOUS_OOC_RE.test(clean) || PROMPT_INJECTION_RE.test(clean)) {
    return {
      handled: true,
      intent: 'di_luar_konteks',
      answer:
        'Maaf, saya hanya bisa membantu pertanyaan seputar Kost Umik Susi (profil kost, ketersediaan kamar, harga, fasilitas, aturan, survei, dan lokasi Rungkut). Jika ada pertanyaan tentang kost, silakan tanyakan ya.',
      isTrouble: false,
    };
  }
  if (COMPLAINT_RE.test(clean)) {
    const matchedCode = rooms.find((r) => {
      const escaped = String(r.code || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return escaped && new RegExp(`\\b${escaped}\\b`, 'i').test(clean);
    })?.code;
    const roomNote = matchedCode ? ` untuk kamar ${matchedCode}` : '';
    const waDisplay = property?.whatsapp_number
      ? property.whatsapp_number.replace(/^62/, '0')
      : '0813-1089-2977';
    return {
      handled: true,
      intent: 'keluhan',
      answer: `Maaf atas kendala yang Anda alami${roomNote}. Laporan kerusakan atau keluhan perlu ditindaklanjuti langsung oleh pengelola melalui WhatsApp di ${waDisplay}${waUrl ? '' : ''}. Sertakan kode kamar dan foto kondisi bila memungkinkan.`,
      isTrouble: false,
    };
  }
  return { handled: false };
}

function extractCodesFromMessage(cleanText, rooms = []) {
  const codes = [];
  for (const room of rooms) {
    const code = String(room.code || '').trim();
    if (!code) continue;
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(cleanText)) {
      codes.push(code);
    }
  }
  return codes;
}

function resolveRoomCodeFromHistory(cleanText, history = [], rooms = []) {
  const hasFollowUpCue =
    /\b(itu|tadi|tersebut|kamarnya|harganya|fasilitasnya|statusnya|ukurannya|masih kosong|masih tersedia|bisa berdua)\b/i.test(
      cleanText,
    );
  if (!hasFollowUpCue || !Array.isArray(history) || history.length === 0) {
    return null;
  }
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    const codes = extractCodesFromMessage(normalizeText(item?.content || ''), rooms);
    if (codes.length === 1) {
      return codes[0];
    }
  }
  return null;
}

function extractAcPreference(clean) {
  if (
    /\b(non[\s-]?ac|tanpa ac|tidak(?:\s+(?:ada|pakai|pake|ber))?\s*ac|(?:nggak|ngga|gak|ga|gk)\s*(?:ada|pakai|pake)?\s*ac|bukan ac|kipas)\b/i.test(
      clean,
    )
  ) {
    return false;
  }
  if (/\b(ac|ber[\s-]?ac)\b/i.test(clean)) {
    return true;
  }
  return null;
}

function resolveFiltersFromHistory(cleanText, history = [], rooms = []) {
  const isEllipticalFollowUp =
    /\b(mana|yang|yg|kalau|kalo|itu|tadi|tersebut|dari itu)\b/i.test(cleanText) &&
    cleanText.split(' ').length <= 7;
  if (!isEllipticalFollowUp || !Array.isArray(history) || history.length === 0) {
    return { wantsAc: null, wantsHouse: null, budgetMin: null, budgetMax: null };
  }

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if (item?.role !== 'user') continue;
    const prevClean = normalizeText(item.content || '');
    if (!prevClean) continue;
    if (extractCodesFromMessage(prevClean, rooms).length > 0) break;
    const prevAc = extractAcPreference(prevClean);
    const prevBudget = extractBudget(prevClean);
    let prevHouse = null;
    const prevHouseClean = prevClean.replace(/\b(bulan|minggu|pekan|tahun|hari)\s+depan\b/gi, '');
    if (/\b(bangunan depan|rumah depan|gedung depan|bagian depan|blok depan|depan)\b/i.test(prevHouseClean)) {
      prevHouse = 'depan';
    } else if (
      /\b(bangunan belakang|rumah belakang|gedung belakang|bagian belakang|blok belakang|belakang)\b/i.test(
        prevHouseClean,
      )
    ) {
      prevHouse = 'belakang';
    }
    if (prevAc !== null || prevHouse !== null || prevBudget.budgetMax !== null || prevBudget.budgetMin !== null) {
      return {
        wantsAc: prevAc,
        wantsHouse: prevHouse,
        budgetMin: prevBudget.budgetMin,
        budgetMax: prevBudget.budgetMax,
      };
    }
  }
  return { wantsAc: null, wantsHouse: null, budgetMin: null, budgetMax: null };
}

export function analyzeDynamicQuery(message, rooms = [], property = null, options = {}) {
  const { context = null, history = [] } = options || {};
  const clean = normalizeText(message);

  // Deteksi kode kamar aktual dari database
  let roomCodes = extractCodesFromMessage(clean, rooms);

  const isCompare = /\b(banding|bandingkan|perbandingan|beda|bedanya|perbedaan|vs|versus|dibanding|pilih mana)\b/i.test(
    clean,
  );
  const isRecommend = /\b(rekomendasi|rekomendasikan|saran|sarankan|cocok|terbaik|pilihan|bagus|worth)\b/i.test(
    clean,
  );
  const isCheapest = /\b(termurah|paling murah|paling terjangkau)\b/i.test(clean);
  const isMostExpensive = /\b(termahal|paling mahal)\b/i.test(clean);
  const asksPluralOrOther =
    /\b(semua kamar|daftar kamar|list kamar|stok kamar|sisa kamar|kamar apa saja|kamar lain|selain|lebih murah|lebih mahal)\b/i.test(
      clean,
    );
  const isAvailability =
    /\b(kosong|tersedia|available|ready|masih ada|ada kamar|kamar apa saja|daftar kamar|list kamar|stok kamar|sisa kamar|semua kamar|tipe kamar|info kamar|pilihan kamar|mana yang kosong)\b/i.test(
      clean,
    );
  const isPriceOrFacility =
    /\b(harga|harganya|biaya|biayanya|tarif|tarifnya|sewa|sewanya|murah|termurah|mahal|termahal|budget|bajet|fasilitas|fasilitasnya|ac|wifi|kamar mandi|luas|luasnya|ukuran|ukurannya)\b/i.test(
      clean,
    );
  const isRegionSearch =
    /\b(daerah|wilayah|kecamatan|lokasi|alamat|area|kost di|kos di|cari kost|cari kos)\b/i.test(clean);

  let { budgetMin, budgetMax } = extractBudget(clean);

  let wantsAc = extractAcPreference(clean);

  let wantsStatus = null;
  if (/\b(kosong|tersedia|available|ready|belum terisi)\b/i.test(clean)) {
    wantsStatus = 'available';
  } else if (/\b(terisi|penuh|occupied)\b/i.test(clean)) {
    wantsStatus = 'occupied';
  }

  // Hindari salah deteksi ungkapan waktu seperti "bulan depan" / "minggu depan"
  const cleanForHouse = clean.replace(
    /\b(bulan|minggu|pekan|tahun|hari)\s+depan\b/gi,
    '',
  );
  let wantsHouse = null;
  if (/\b(bangunan depan|rumah depan|gedung depan|bagian depan|blok depan|depan)\b/i.test(cleanForHouse)) {
    wantsHouse = 'depan';
  } else if (
    /\b(bangunan belakang|rumah belakang|gedung belakang|bagian belakang|blok belakang|belakang)\b/i.test(
      cleanForHouse,
    )
  ) {
    wantsHouse = 'belakang';
  }

  const facilityMap = new Map();
  for (const room of rooms) {
    for (const name of getRoomFacilityNames(room)) {
      facilityMap.set(name.toLowerCase(), name);
    }
  }
  const requestedFacilities = [];
  for (const [lower, original] of facilityMap.entries()) {
    if (lower === 'ac') continue; // ditangani oleh wantsAc
    if (clean.includes(lower)) {
      requestedFacilities.push(original);
    }
  }
  // Alias umum fasilitas kamar (fasilitas bersama seperti WiFi/parkir/dapur ditangani terpisah di profil kost)
  if (/\b(km dalam|kamar mandi dalam|mandi dalam)\b/i.test(clean)) {
    const match = [...facilityMap.values()].find((n) => n.toLowerCase().includes('mandi dalam'));
    if (match && !requestedFacilities.includes(match)) requestedFacilities.push(match);
  }

  const sharedFacilityQuery = detectSharedFacilityQuery(clean, property);
  const hasSharedFacilityIntent =
    sharedFacilityQuery.asksOverview || sharedFacilityQuery.asked.length > 0;

  const mentionedRegion = extractMentionedRegion(clean);
  const asksNonMaleGender = /\b(putri|cewek|perempuan|wanita|campur|pasutri)\b/i.test(clean);

  // Pertanyaan aturan/kebijakan murni tanpa filter kamar sebaiknya ditangani Static KB RAG
  const isPurePolicyOrRule =
    /\b(jam malam|aturan|peraturan|tata tertib|tamu|menginap|bayar|pembayaran|dp|deposit|uang jaminan|booking|pesan kamar|survey|survei|wa|whatsapp|listrik|air|token|putra atau putri|khusus putra|parkir mobil|sekamar berdua|berdua|hewan|peliharaan|kucing|anjing|merokok|rokok|pasutri|ktp|identitas|galon|air minum|lampu|kerusakan|nego|diskon|tawar|pengelola tinggal)\b/i.test(
      clean,
    ) &&
    roomCodes.length === 0 &&
    !isAvailability &&
    !isCompare &&
    !isRecommend &&
    !isCheapest &&
    !isMostExpensive &&
    budgetMax === null &&
    budgetMin === null &&
    wantsAc === null &&
    requestedFacilities.length === 0;

  // Warisi filter eliptis dari giliran sebelumnya (mis. "apakah ada kamar ac?" -> "mana yang kosong?")
  if (
    !isPurePolicyOrRule &&
    roomCodes.length === 0 &&
    wantsAc === null &&
    wantsHouse === null &&
    budgetMax === null &&
    budgetMin === null &&
    requestedFacilities.length === 0
  ) {
    const inherited = resolveFiltersFromHistory(clean, history, rooms);
    if (inherited.wantsAc !== null) wantsAc = inherited.wantsAc;
    if (inherited.wantsHouse !== null) wantsHouse = inherited.wantsHouse;
    if (inherited.budgetMax !== null) budgetMax = inherited.budgetMax;
    if (inherited.budgetMin !== null) budgetMin = inherited.budgetMin;
  }

  if (!isPurePolicyOrRule && !asksPluralOrOther) {
    const contextRoomCode = context?.room_code
      ? rooms.find((r) => String(r.code || '').toLowerCase() === String(context.room_code).trim().toLowerCase())
          ?.code || null
      : null;

    if (contextRoomCode && !roomCodes.includes(contextRoomCode)) {
      const explicitCurrentRoomRef = /\b(kamar ini|di sini|ruangan ini)\b/i.test(clean);
      const hasBroadFilter =
        wantsAc !== null ||
        wantsHouse !== null ||
        budgetMax !== null ||
        budgetMin !== null ||
        requestedFacilities.length > 0 ||
        isRecommend ||
        isCheapest ||
        isMostExpensive;
      const hasDeicticQuestion =
        /\b(harganya|harga|ukurannya|ukuran|luasnya|luas|fasilitasnya|statusnya|masih kosong|masih tersedia|bisa berdua)\b/i.test(
          clean,
        );

      if (
        explicitCurrentRoomRef ||
        (isCompare && roomCodes.length === 1) ||
        (!hasBroadFilter && hasDeicticQuestion)
      ) {
        roomCodes = [contextRoomCode, ...roomCodes];
      }
    } else if (roomCodes.length === 0) {
      const historyCode = resolveRoomCodeFromHistory(clean, history, rooms);
      if (historyCode) {
        roomCodes = [historyCode];
      }
    }
  }

  const hasRoomCriteria =
    roomCodes.length > 0 ||
    isCompare ||
    isRecommend ||
    isCheapest ||
    isMostExpensive ||
    isAvailability ||
    budgetMax !== null ||
    budgetMin !== null ||
    wantsAc !== null ||
    wantsStatus !== null ||
    wantsHouse !== null ||
    requestedFacilities.length > 0 ||
    mentionedRegion !== null;

  const isSharedFacilityOnly = !isPurePolicyOrRule && hasSharedFacilityIntent && !hasRoomCriteria;

  const isDynamicIntent =
    !isPurePolicyOrRule &&
    (hasRoomCriteria ||
      hasSharedFacilityIntent ||
      (isPriceOrFacility && /\b(kamar|tipe|rumah|berapa|murah|mahal|termurah|termahal)\b/i.test(clean)) ||
      (isRegionSearch && /\b(cari|ada|daerah|wilayah|kecamatan|di )\b/i.test(clean)));

  return {
    isDynamicIntent,
    isSharedFacilityOnly,
    sharedFacilityQuery,
    roomCodes,
    isCompare,
    isRecommend,
    isCheapest,
    isMostExpensive,
    isAvailability,
    isPriceOrFacility,
    isRegionSearch,
    asksNonMaleGender,
    budgetMin,
    budgetMax,
    wantsAc,
    wantsStatus,
    wantsHouse,
    requestedFacilities,
    mentionedRegion,
  };
}

function formatRoomLine(room) {
  const facilities = getRoomFacilityNames(room);
  const facText = facilities.length > 0 ? facilities.join(', ') : 'belum tercatat';
  const sizeText = room.size_m2 ? `, ${room.size_m2} m²` : '';
  const statusText = STATUS_LABELS[room.status] || room.status;
  const ac = isRoomAc(room);
  return `- **Kamar ${room.code}** (${displayRoomType(room)}, bangunan ${room.house}${sizeText}) — **${formatRupiah(room.price_monthly)}/bulan**, Status: **${statusText}**, AC: ${ac ? 'Ya' : 'Tidak'}. Fasilitas: ${facText}.`;
}

function filterRoomsByCriteria(rooms, analysis) {
  return rooms.filter((room) => {
    if (analysis.wantsStatus && room.status !== analysis.wantsStatus) return false;
    if (analysis.wantsAc !== null && isRoomAc(room) !== analysis.wantsAc) return false;
    if (analysis.wantsHouse && room.house !== analysis.wantsHouse) return false;
    if (analysis.budgetMax !== null && Number(room.price_monthly) > analysis.budgetMax) return false;
    if (analysis.budgetMin !== null && Number(room.price_monthly) < analysis.budgetMin) return false;
    if (analysis.requestedFacilities.length > 0) {
      const roomFacs = getRoomFacilityNames(room).map((f) => f.toLowerCase());
      const hasAll = analysis.requestedFacilities.every((req) =>
        roomFacs.some((rf) => rf.includes(req.toLowerCase())),
      );
      if (!hasAll) return false;
    }
    return true;
  });
}

function buildComparisonAnswer(analysis, rooms) {
  let targets = [];
  if (analysis.roomCodes.length >= 2) {
    targets = analysis.roomCodes
      .map((code) => rooms.find((r) => r.code.toLowerCase() === code.toLowerCase()))
      .filter(Boolean);
  } else if (analysis.roomCodes.length === 1) {
    const first = rooms.find((r) => r.code.toLowerCase() === analysis.roomCodes[0].toLowerCase());
    const other = rooms.find(
      (r) => r.code.toLowerCase() !== analysis.roomCodes[0].toLowerCase() && r.room_type !== first?.room_type,
    );
    if (first && other) targets = [first, other];
  } else {
    // Bandingkan perwakilan tipe kamar yang berbeda (misal AC vs Non-AC atau termurah vs termahal)
    const sorted = [...rooms].sort((a, b) => a.price_monthly - b.price_monthly);
    const nonAc = sorted.find((r) => !isRoomAc(r));
    const ac = sorted.find((r) => isRoomAc(r));
    if (nonAc && ac) {
      targets = [nonAc, ac];
    } else if (sorted.length >= 2) {
      targets = [sorted[0], sorted[sorted.length - 1]];
    }
  }

  if (targets.length < 2) {
    return null;
  }

  const lines = [
    'Berikut **perbandingan kamar berdasarkan data aktual database** Kost Umik Susi:',
    ...targets.slice(0, 4).map(formatRoomLine),
  ];
  const minRoom = targets.reduce((a, b) => (a.price_monthly <= b.price_monthly ? a : b));
  const maxRoom = targets.reduce((a, b) => (a.price_monthly >= b.price_monthly ? a : b));
  if (minRoom.code !== maxRoom.code) {
    const diff = maxRoom.price_monthly - minRoom.price_monthly;
    lines.push(
      `Selisih harga antara **${minRoom.code}** (${formatRupiah(minRoom.price_monthly)}) dan **${maxRoom.code}** (${formatRupiah(maxRoom.price_monthly)}) adalah **${formatRupiah(diff)}/bulan**.`,
    );
  }

  return {
    answer: lines.join('\n'),
    matchedRooms: targets.slice(0, 4).map(toRoomSummary),
  };
}

function buildRecommendationAnswer(analysis, rooms) {
  let pool = filterRoomsByCriteria(rooms, analysis);
  let fallbackUsed = false;

  if (pool.length === 0 && analysis.wantsStatus === 'available') {
    pool = filterRoomsByCriteria(rooms, { ...analysis, wantsStatus: null });
    fallbackUsed = true;
  }

  if (pool.length === 0) {
    return null;
  }

  const ranked = [...pool].sort((a, b) => {
    const aAvail = a.status === 'available' ? 0 : 1;
    const bAvail = b.status === 'available' ? 0 : 1;
    if (aAvail !== bAvail) return aAvail - bAvail;
    return a.price_monthly - b.price_monthly;
  });

  const top = ranked.slice(0, 5);
  const header = fallbackUsed
    ? 'Belum ada kamar berstatus **Tersedia** yang cocok persis, namun berikut kamar terdekat di database:'
    : 'Berikut **rekomendasi kamar terbaik dari data aktual database** sesuai kebutuhan Anda:';

  return {
    answer: [header, ...top.map(formatRoomLine)].join('\n'),
    matchedRooms: top.map(toRoomSummary),
  };
}

function buildSharedFacilityAnswer(sharedFacilityQuery, propertyName) {
  const { asksOverview, asked, sharedList } = sharedFacilityQuery || {
    asksOverview: false,
    asked: [],
    sharedList: [],
  };

  if (asked.length > 0) {
    const available = asked.filter((item) => item.availableInProperty);
    const missing = asked.filter((item) => !item.availableInProperty);
    const parts = [];

    if (available.length > 0) {
      const labels = available.map((item) => `**${item.label}**`).join(', ');
      parts.push(
        `Ya, ${labels} tersedia sebagai **fasilitas bersama untuk semua penghuni** di **${propertyName}** (berlaku untuk seluruh kamar).`,
      );
    }
    if (missing.length > 0) {
      const labels = missing.map((item) => `**${item.label}**`).join(', ');
      parts.push(
        `Untuk ${labels}, belum tercatat pada daftar fasilitas bersama di profil **${propertyName}**. Silakan konfirmasi langsung ke pengelola.`,
      );
    }
    if (sharedList.length > 0 && (missing.length > 0 || sharedList.length > available.length)) {
      parts.push(`Fasilitas bersama yang tercatat untuk semua penghuni: ${sharedList.join(', ')}.`);
    }
    return parts.join('\n\n');
  }

  if (asksOverview) {
    if (sharedList.length > 0) {
      return [
        `Fasilitas bersama untuk **semua penghuni** di **${propertyName}** (berlaku untuk seluruh kamar):`,
        ...sharedList.map((item) => `- ${item}`),
      ].join('\n');
    }
    return `Daftar fasilitas bersama di profil **${propertyName}** belum dicatat. Silakan tanyakan langsung ke pengelola lewat WhatsApp.`;
  }

  return '';
}

function buildSharedFacilityFootnote(sharedFacilityQuery, propertyName) {
  const asked = sharedFacilityQuery?.asked || [];
  if (asked.length === 0) return '';
  const available = asked.filter((item) => item.availableInProperty);
  const missing = asked.filter((item) => !item.availableInProperty);
  const notes = [];
  if (available.length > 0) {
    const labels = available.map((item) => `**${item.label}**`).join(', ');
    notes.push(`${labels} adalah fasilitas bersama untuk semua penghuni di **${propertyName}**.`);
  }
  if (missing.length > 0) {
    const labels = missing.map((item) => `**${item.label}**`).join(', ');
    notes.push(`${labels} belum tercatat pada daftar fasilitas bersama di profil kost.`);
  }
  return notes.length > 0 ? `\n\n**Catatan fasilitas bersama:** ${notes.join(' ')}` : '';
}

export function buildDynamicAnswer(analysis, rooms = [], property = null, waUrl = null) {
  if (!analysis.isDynamicIntent) {
    return { handled: false, answer: '', matchedRooms: [], sources: [], isFallbackTrouble: false };
  }

  const propertyName = property?.name || 'Kost Umik Susi';
  const propertyAddress = property?.address || 'Surabaya';
  const dbSource = {
    doc_id: 'db:rooms_verified',
    type: 'database',
    title: `Data Aktual Database (${rooms.length} kamar terverifikasi)`,
    score: 1.0,
    metadata: { property_name: propertyName, property_address: propertyAddress },
  };
  const genderNote = analysis.asksNonMaleGender
    ? `**Catatan:** **${propertyName}** adalah **kost khusus putra** (tidak tersedia untuk putri/campur).\n\n`
    : '';
  const sharedFootnote = buildSharedFacilityFootnote(analysis.sharedFacilityQuery, propertyName);

  // 0. Pertanyaan fasilitas bersama saja -> jawab sebagai fasilitas untuk semua penghuni, tanpa daftar kode kamar
  if (analysis.isSharedFacilityOnly) {
    const sharedAnswer = buildSharedFacilityAnswer(analysis.sharedFacilityQuery, propertyName);
    if (sharedAnswer) {
      return {
        handled: true,
        answer: `${genderNote}${sharedAnswer}`,
        matchedRooms: [],
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  // 1. Cek pencarian wilayah luar alamat kost di database
  if (analysis.mentionedRegion) {
    const regionName = analysis.mentionedRegion.name;
    const addressLower = propertyAddress.toLowerCase();
    const matchesDbAddress = addressLower.includes(regionName.toLowerCase());

    if (!matchesDbAddress) {
      const availableRooms = rooms.filter((r) => r.status === 'available');
      const lines = [
        `Berdasarkan data aktual saat ini hanya tersedia unit **${propertyName}** yang berlokasi di **${propertyAddress}** (bukan di wilayah **${regionName}**).`,
        rooms.length > 0
          ? `Di lokasi ${propertyAddress} sendiri tercatat **${rooms.length} kamar terverifikasi** (${availableRooms.length} berstatus Tersedia) dengan harga mulai **${formatRupiah(Math.min(...rooms.map((r) => r.price_monthly)))}/bulan**.`
          : 'Saat ini belum ada data kamar terverifikasi.',
      ];
      return {
        handled: true,
        answer: `${genderNote}${lines.join('\n')}`,
        matchedRooms: availableRooms.slice(0, 5).map(toRoomSummary),
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  if (rooms.length === 0) {
    return {
      handled: true,
      answer: `Saat ini belum ada data kamar terverifikasi untuk **${propertyName}**.${waUrl ? ' Silakan hubungi pengelola melalui WhatsApp untuk konfirmasi ketersediaan terbaru.' : ''}`,
      matchedRooms: [],
      sources: [dbSource],
      isFallbackTrouble: true,
    };
  }

  // 2. Detail kode kamar spesifik (tanpa mode compare)
  if (analysis.roomCodes.length === 1 && !analysis.isCompare) {
    const target = rooms.find((r) => r.code.toLowerCase() === analysis.roomCodes[0].toLowerCase());
    if (target) {
      const desc = target.description ? `\nCatatan kamar: ${target.description}` : '';
      return {
        handled: true,
        answer: `${genderNote}Informasi aktual **Kamar ${target.code}**:\n${formatRoomLine(target)}${desc}`,
        matchedRooms: [toRoomSummary(target)],
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  // 3. Perbandingan kamar
  if (analysis.isCompare) {
    const cmp = buildComparisonAnswer(analysis, rooms);
    if (cmp) {
      return {
        handled: true,
        answer: `${genderNote}${cmp.answer}`,
        matchedRooms: cmp.matchedRooms,
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  // 4. Termurah / termahal
  if (analysis.isCheapest || analysis.isMostExpensive) {
    let pool = filterRoomsByCriteria(rooms, analysis);
    if (pool.length === 0 && analysis.wantsStatus === 'available') {
      pool = filterRoomsByCriteria(rooms, { ...analysis, wantsStatus: null });
    }
    if (pool.length > 0) {
      const sorted = [...pool].sort((a, b) =>
        analysis.isCheapest ? a.price_monthly - b.price_monthly : b.price_monthly - a.price_monthly,
      );
      const targetPrice = sorted[0].price_monthly;
      const top = sorted.filter((r) => r.price_monthly === targetPrice).slice(0, 4);
      const label = analysis.isCheapest ? 'paling terjangkau' : 'dengan harga tertinggi';
      return {
        handled: true,
        answer: `${genderNote}Kamar ${label} di **${propertyName}** (${formatRupiah(targetPrice)}/bulan):\n${top.map(formatRoomLine).join('\n')}`,
        matchedRooms: top.map(toRoomSummary),
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  // 5. Rekomendasi kamar
  if (analysis.isRecommend) {
    const rec = buildRecommendationAnswer(analysis, rooms);
    if (rec) {
      return {
        handled: true,
        answer: `${genderNote}${rec.answer}`,
        matchedRooms: rec.matchedRooms,
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }
  }

  // 6. Filter berdasarkan kriteria (budget, AC, status, bangunan, fasilitas)
  const hasExplicitFilter =
    analysis.budgetMax !== null ||
    analysis.budgetMin !== null ||
    analysis.wantsAc !== null ||
    analysis.wantsStatus !== null ||
    analysis.wantsHouse !== null ||
    analysis.requestedFacilities.length > 0;

  if (hasExplicitFilter) {
    const matched = filterRoomsByCriteria(rooms, analysis).sort((a, b) => a.price_monthly - b.price_monthly);
    if (matched.length === 0) {
      const minPrice = Math.min(...rooms.map((r) => r.price_monthly));
      const maxPrice = Math.max(...rooms.map((r) => r.price_monthly));
      return {
        handled: true,
        answer: `${genderNote}Tidak ditemukan kamar yang sesuai seluruh kriteria tersebut. Rentang harga kamar terverifikasi di **${propertyName}** saat ini adalah **${formatRupiah(minPrice)} – ${formatRupiah(maxPrice)}/bulan**.`,
        matchedRooms: [],
        sources: [dbSource],
        isFallbackTrouble: false,
      };
    }

    const shown = matched.slice(0, 8);
    const extra = matched.length > shown.length ? `\n_(Menampilkan ${shown.length} dari ${matched.length} kamar yang cocok.)_` : '';
    return {
      handled: true,
      answer: `${genderNote}Ditemukan **${matched.length} kamar** di **${propertyName}** yang sesuai kriteria:\n${shown.map(formatRoomLine).join('\n')}${extra}${sharedFootnote}`,
      matchedRooms: shown.map(toRoomSummary),
      sources: [dbSource],
      isFallbackTrouble: false,
    };
  }

  // 7. Ringkasan umum daftar kamar / wilayah kost di database
  const available = rooms.filter((r) => r.status === 'available');
  const minPrice = Math.min(...rooms.map((r) => r.price_monthly));
  const maxPrice = Math.max(...rooms.map((r) => r.price_monthly));
  const preview = (available.length > 0 ? available : rooms).slice(0, 6);

  const summaryHeader = [
    `${genderNote}Data aktual **${propertyName}** (${propertyAddress}):`,
    `- Total kamar terverifikasi: **${rooms.length} kamar** (${available.length} berstatus **Tersedia**).`,
    `- Rentang harga bulanan: **${formatRupiah(minPrice)} – ${formatRupiah(maxPrice)}**.`,
    '',
    available.length > 0 ? 'Kamar yang sedang **Tersedia**:' : 'Daftar kamar terverifikasi:',
  ];

  return {
    handled: true,
    answer: [...summaryHeader, ...preview.map(formatRoomLine)].join('\n'),
    matchedRooms: preview.map(toRoomSummary),
    sources: [dbSource],
    isFallbackTrouble: false,
  };
}
