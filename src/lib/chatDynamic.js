import { SURABAYA_SUBDISTRICTS } from './aiClient.js';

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

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getRoomFacilityNames(room) {
  return (room?.facilities || [])
    .map((f) => (typeof f === 'string' ? f : f?.name))
    .filter(Boolean);
}

function toRoomSummary(room) {
  return {
    code: room.code,
    room_type: room.room_type,
    house: room.house,
    price_monthly: room.price_monthly,
    has_ac: Boolean(room.has_ac),
    size_m2: room.size_m2 ?? null,
    status: room.status,
    facilities: getRoomFacilityNames(room),
  };
}

function parseMoneyValue(rawNum, unit) {
  const normalized = Number(String(rawNum).replace(/\./g, '').replace(',', '.'));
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

export function analyzeDynamicQuery(message, rooms = [], _property = null) {
  const clean = normalizeText(message);

  // Deteksi kode kamar aktual dari database
  const roomCodes = [];
  for (const room of rooms) {
    const code = String(room.code || '').trim();
    if (!code) continue;
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(clean)) {
      roomCodes.push(code);
    }
  }

  const isCompare = /\b(banding|bandingkan|perbandingan|beda|bedanya|perbedaan|vs|versus|dibanding|pilih mana)\b/i.test(
    clean,
  );
  const isRecommend = /\b(rekomendasi|rekomendasikan|saran|sarankan|cocok|terbaik|pilihan|bagus|worth)\b/i.test(
    clean,
  );
  const isAvailability =
    /\b(kosong|tersedia|available|ready|masih ada|ada kamar|kamar apa saja|daftar kamar|list kamar|stok kamar|sisa kamar|semua kamar)\b/i.test(
      clean,
    );
  const isPriceOrFacility =
    /\b(harga|biaya|tarif|sewa|murah|termurah|mahal|budget|bajet|fasilitas|fasilitasnya|ac|wifi|kamar mandi|luas|ukuran)\b/i.test(
      clean,
    );
  const isRegionSearch =
    /\b(daerah|wilayah|kecamatan|lokasi|alamat|area|kost di|kos di|cari kost|cari kos)\b/i.test(clean);

  const { budgetMin, budgetMax } = extractBudget(clean);

  let wantsAc = null;
  if (/\b(non[\s-]?ac|tanpa ac|tidak ac|gak ac|ga ac|kipas)\b/i.test(clean)) {
    wantsAc = false;
  } else if (/\b(ac|ber[\s-]?ac)\b/i.test(clean)) {
    wantsAc = true;
  }

  let wantsStatus = null;
  if (/\b(kosong|tersedia|available|ready|belum terisi)\b/i.test(clean)) {
    wantsStatus = 'available';
  } else if (/\b(terisi|penuh|occupied)\b/i.test(clean)) {
    wantsStatus = 'occupied';
  }

  let wantsHouse = null;
  if (/\b(bangunan depan|rumah depan|gedung depan|\bdepan\b)\b/i.test(clean)) {
    wantsHouse = 'depan';
  } else if (/\b(bangunan belakang|rumah belakang|gedung belakang|\bbelakang\b)\b/i.test(clean)) {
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
  // Alias umum fasilitas
  if (/\b(km dalam|kamar mandi dalam|mandi dalam)\b/i.test(clean)) {
    const match = [...facilityMap.values()].find((n) => n.toLowerCase().includes('mandi dalam'));
    if (match && !requestedFacilities.includes(match)) requestedFacilities.push(match);
  }
  if (/\b(wi-?fi|internet)\b/i.test(clean)) {
    const match = [...facilityMap.values()].find((n) => n.toLowerCase().includes('wifi'));
    if (match && !requestedFacilities.includes(match)) requestedFacilities.push(match);
  }

  const mentionedRegion = extractMentionedRegion(clean);

  // Pertanyaan aturan/kebijakan murni tanpa filter kamar sebaiknya ditangani Static KB RAG
  const isPurePolicyOrRule =
    /\b(jam malam|aturan|peraturan|tamu|menginap|bayar|pembayaran|dp|deposit|booking|survey|survei|wa|whatsapp|listrik|air|token|putra atau putri|khusus putra|parkir mobil)\b/i.test(
      clean,
    ) &&
    roomCodes.length === 0 &&
    !isAvailability &&
    !isCompare &&
    !isRecommend &&
    budgetMax === null &&
    budgetMin === null &&
    wantsAc === null &&
    requestedFacilities.length === 0;

  const isDynamicIntent =
    !isPurePolicyOrRule &&
    (roomCodes.length > 0 ||
      isCompare ||
      isRecommend ||
      isAvailability ||
      budgetMax !== null ||
      budgetMin !== null ||
      wantsAc !== null ||
      wantsStatus !== null ||
      wantsHouse !== null ||
      requestedFacilities.length > 0 ||
      mentionedRegion !== null ||
      (isPriceOrFacility && /\b(kamar|tipe|rumah|berapa|murah)\b/i.test(clean)) ||
      (isRegionSearch && /\b(cari|ada|daerah|wilayah|kecamatan|di )\b/i.test(clean)));

  return {
    isDynamicIntent,
    roomCodes,
    isCompare,
    isRecommend,
    isAvailability,
    isPriceOrFacility,
    isRegionSearch,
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
  return `- **Kamar ${room.code}** (${room.room_type}, bangunan ${room.house}${sizeText}) — **${formatRupiah(room.price_monthly)}/bulan**, Status: **${statusText}**, AC: ${room.has_ac ? 'Ya' : 'Tidak'}. Fasilitas: ${facText}.`;
}

function filterRoomsByCriteria(rooms, analysis) {
  return rooms.filter((room) => {
    if (analysis.wantsStatus && room.status !== analysis.wantsStatus) return false;
    if (analysis.wantsAc !== null && Boolean(room.has_ac) !== analysis.wantsAc) return false;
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
    const nonAc = sorted.find((r) => !r.has_ac);
    const ac = sorted.find((r) => r.has_ac);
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

export function buildDynamicAnswer(analysis, rooms = [], property = null, waUrl = null) {
  if (!analysis.isDynamicIntent) {
    return { handled: false, answer: '', matchedRooms: [], sources: [] };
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

  // 1. Cek pencarian wilayah luar alamat kost di database
  if (analysis.mentionedRegion) {
    const regionName = analysis.mentionedRegion.name;
    const addressLower = propertyAddress.toLowerCase();
    const matchesDbAddress = addressLower.includes(regionName.toLowerCase());

    if (!matchesDbAddress) {
      const availableRooms = rooms.filter((r) => r.status === 'available');
      const lines = [
        `Berdasarkan data aktual di database, saat ini hanya tersedia unit **${propertyName}** yang berlokasi di **${propertyAddress}** (bukan di wilayah **${regionName}**).`,
        rooms.length > 0
          ? `Di lokasi ${propertyAddress} sendiri tercatat **${rooms.length} kamar terverifikasi** (${availableRooms.length} berstatus Tersedia) dengan harga mulai **${formatRupiah(Math.min(...rooms.map((r) => r.price_monthly)))}/bulan**.`
          : 'Saat ini belum ada data kamar terverifikasi di database.',
      ];
      return {
        handled: true,
        answer: lines.join('\n'),
        matchedRooms: availableRooms.slice(0, 5).map(toRoomSummary),
        sources: [dbSource],
      };
    }
  }

  if (rooms.length === 0) {
    return {
      handled: true,
      answer: `Saat ini belum ada data kamar terverifikasi di database **${propertyName}**.${waUrl ? ' Silakan hubungi pengelola melalui WhatsApp untuk konfirmasi ketersediaan terbaru.' : ''}`,
      matchedRooms: [],
      sources: [dbSource],
    };
  }

  // 2. Detail kode kamar spesifik (tanpa mode compare)
  if (analysis.roomCodes.length === 1 && !analysis.isCompare) {
    const target = rooms.find((r) => r.code.toLowerCase() === analysis.roomCodes[0].toLowerCase());
    if (target) {
      const desc = target.description ? `\nCatatan kamar: ${target.description}` : '';
      return {
        handled: true,
        answer: `Informasi aktual **Kamar ${target.code}** dari database:\n${formatRoomLine(target)}${desc}`,
        matchedRooms: [toRoomSummary(target)],
        sources: [dbSource],
      };
    }
  }

  // 3. Perbandingan kamar
  if (analysis.isCompare) {
    const cmp = buildComparisonAnswer(analysis, rooms);
    if (cmp) {
      return {
        handled: true,
        answer: cmp.answer,
        matchedRooms: cmp.matchedRooms,
        sources: [dbSource],
      };
    }
  }

  // 4. Rekomendasi kamar
  if (analysis.isRecommend) {
    const rec = buildRecommendationAnswer(analysis, rooms);
    if (rec) {
      return {
        handled: true,
        answer: rec.answer,
        matchedRooms: rec.matchedRooms,
        sources: [dbSource],
      };
    }
  }

  // 5. Filter berdasarkan kriteria (budget, AC, status, bangunan, fasilitas)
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
        answer: `Tidak ditemukan kamar di database yang sesuai seluruh kriteria tersebut. Rentang harga kamar terverifikasi di **${propertyName}** saat ini adalah **${formatRupiah(minPrice)} – ${formatRupiah(maxPrice)}/bulan**.`,
        matchedRooms: [],
        sources: [dbSource],
      };
    }

    const shown = matched.slice(0, 8);
    const extra = matched.length > shown.length ? `\n_(Menampilkan ${shown.length} dari ${matched.length} kamar yang cocok.)_` : '';
    return {
      handled: true,
      answer: `Ditemukan **${matched.length} kamar** di database **${propertyName}** yang sesuai kriteria:\n${shown.map(formatRoomLine).join('\n')}${extra}`,
      matchedRooms: shown.map(toRoomSummary),
      sources: [dbSource],
    };
  }

  // 6. Ringkasan umum daftar kamar / wilayah kost di database
  const available = rooms.filter((r) => r.status === 'available');
  const minPrice = Math.min(...rooms.map((r) => r.price_monthly));
  const maxPrice = Math.max(...rooms.map((r) => r.price_monthly));
  const preview = (available.length > 0 ? available : rooms).slice(0, 6);

  const summaryHeader = [
    `Data aktual **${propertyName}** (${propertyAddress}):`,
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
  };
}
