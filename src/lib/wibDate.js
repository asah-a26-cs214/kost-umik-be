const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatIsoDateUtc(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseIsoDate(value) {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utcDate: dt, iso: `${match[1]}-${match[2]}-${match[3]}` };
}

/** Mengembalikan tanggal kalender hari ini di WIB (UTC+7 tetap) dalam format YYYY-MM-DD. */
export function wibToday(now = new Date()) {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  return formatIsoDateUtc(shifted);
}

/** Menambah jumlah bulan kalender pada tanggal YYYY-MM-DD (menjepit akhir bulan). */
export function addCalendarMonths(isoDate, months) {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return null;
  const targetMonthIndex = parsed.month - 1 + months;
  const targetYear = parsed.year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(parsed.day, lastDayOfMonth);
  return `${targetYear}-${pad2(normalizedMonth + 1)}-${pad2(clampedDay)}`;
}

/**
 * Format rentang periode 30 hari WIB sesuai aturan tampilan:
 * "17 Nov–16 Des 2026 (30 hari, WIB)" atau lintas tahun "15 Des 2026–13 Jan 2027 (30 hari, WIB)".
 */
export function formatWibPeriodLabel(startIso, endIso, days = 30) {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e) return '';
  const startMonth = SHORT_MONTHS_ID[s.month - 1];
  const endMonth = SHORT_MONTHS_ID[e.month - 1];
  if (s.year === e.year) {
    return `${s.day} ${startMonth}–${e.day} ${endMonth} ${e.year} (${days} hari, WIB)`;
  }
  return `${s.day} ${startMonth} ${s.year}–${e.day} ${endMonth} ${e.year} (${days} hari, WIB)`;
}

/**
 * Menghitung jendela 30 hari kalender WIB (termasuk hari ini WIB dan 29 hari sebelumnya),
 * beserta batas timestamp UTC untuk query SQL `created_at >= startUtcIso AND created_at < endUtcExclusiveIso`.
 */
export function wibWindow30Days(now = new Date()) {
  const endIso = wibToday(now);
  const endParsed = parseIsoDate(endIso);
  const startUtcDate = new Date(endParsed.utcDate.getTime() - 29 * DAY_MS);
  const startIso = formatIsoDateUtc(startUtcDate);

  const startUtcMs = startUtcDate.getTime() - WIB_OFFSET_MS;
  const endExclusiveUtcMs = endParsed.utcDate.getTime() + DAY_MS - WIB_OFFSET_MS;

  return {
    start: startIso,
    end: endIso,
    days: 30,
    startUtcIso: new Date(startUtcMs).toISOString(),
    endUtcExclusiveIso: new Date(endExclusiveUtcMs).toISOString(),
    label: formatWibPeriodLabel(startIso, endIso, 30),
  };
}

/**
 * Validasi `available_from` sesuai spec catalog-reach:
 * - Hanya boleh diisi untuk kamar berstatus `occupied`.
 * - Harus format YYYY-MM-DD yang sah.
 * - Rentang: hari ini (WIB) sampai +6 bulan kalender.
 */
export function validateAvailableFrom(value, status, now = new Date()) {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  if (status !== 'occupied') {
    return {
      ok: false,
      message: 'Tanggal tersedia hanya boleh diisi untuk kamar berstatus terisi.',
    };
  }
  const parsed = parseIsoDate(String(value));
  if (!parsed) {
    return {
      ok: false,
      message: 'Tanggal tersedia harus berupa tanggal yang sah (tahun-bulan-tanggal).',
    };
  }
  const today = wibToday(now);
  const maxDate = addCalendarMonths(today, 6);
  if (parsed.iso < today || parsed.iso > maxDate) {
    return {
      ok: false,
      message: `Tanggal tersedia harus antara ${today} sampai ${maxDate} (WIB).`,
    };
  }
  return { ok: true, value: parsed.iso };
}

/** Tanggal tersedia yang sah untuk tampil di publik: status occupied & >= hari ini WIB. */
export function effectivePublicAvailableFrom(value, status, now = new Date()) {
  if (status !== 'occupied' || !value) return null;
  const parsed = parseIsoDate(String(value));
  if (!parsed) return null;
  return parsed.iso >= wibToday(now) ? parsed.iso : null;
}

/** Menandai apakah tanggal tersedia kamar terisi sudah lewat dari hari ini WIB (untuk pengingat admin). */
export function isAvailableFromOverdue(value, status, now = new Date()) {
  if (status !== 'occupied' || !value) return false;
  const parsed = parseIsoDate(String(value));
  if (!parsed) return false;
  return parsed.iso < wibToday(now);
}
