// Validasi dan agregasi catatan perawatan (maintenance_logs).
// Menolak kontak pribadi (telepon & email), tanpa biaya, tanpa penghapusan.

import { parseIsoDate, wibToday } from './wibDate.js';
import { diffWibDays } from './indicators.js';

export const SHARED_LOCATION = '__shared__';
export const MAX_NOTE_LENGTH = 200;

export const MAINTENANCE_CATEGORIES = [
  'electricity',
  'water',
  'bathroom',
  'furniture',
  'door_lock',
  'internet',
  'other',
];

export const MAINTENANCE_CATEGORY_LABELS = {
  electricity: 'Listrik',
  water: 'Air',
  bathroom: 'Kamar mandi',
  furniture: 'Perabot',
  door_lock: 'Pintu & kunci',
  internet: 'WiFi & internet',
  other: 'Lainnya',
};

export const MAINTENANCE_STATUSES = ['reported', 'in_progress', 'done'];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_CANDIDATE_RE = /(?:\+?\d[\d\s\-().]{7,}\d)/g;

export function containsPrivateContact(text) {
  const s = String(text ?? '');
  if (EMAIL_RE.test(s)) return true;
  const matches = s.match(PHONE_CANDIDATE_RE) || [];
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 9) return true;
  }
  return false;
}

export function validateCreateMaintenance(body = {}, { validRoomCodes = null, todayWib = wibToday() } = {}) {
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  if (!location) {
    return { ok: false, message: 'Lokasi kamar atau area bersama wajib dipilih.' };
  }
  if (location !== SHARED_LOCATION && validRoomCodes instanceof Set && !validRoomCodes.has(location)) {
    return { ok: false, message: `Lokasi "${location}" tidak ditemukan di daftar kamar aktif.` };
  }

  const category = typeof body.category === 'string' ? body.category.trim() : '';
  if (!MAINTENANCE_CATEGORIES.includes(category)) {
    return { ok: false, message: 'Kategori perawatan tidak valid.' };
  }

  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note || note.length > MAX_NOTE_LENGTH) {
    return { ok: false, message: `Keterangan wajib diisi (1–${MAX_NOTE_LENGTH} karakter).` };
  }
  if (containsPrivateContact(note)) {
    return {
      ok: false,
      message: 'Keterangan tidak boleh berisi nomor telepon atau alamat email.',
    };
  }

  const rawDay = typeof body.reported_day === 'string' ? body.reported_day.trim() : todayWib;
  const parsedDay = parseIsoDate(rawDay);
  if (!parsedDay) {
    return { ok: false, message: 'Tanggal laporan harus berupa tanggal yang sah (YYYY-MM-DD).' };
  }
  if (parsedDay.iso > todayWib) {
    return { ok: false, message: 'Tanggal laporan tidak boleh melewati hari ini (WIB).' };
  }

  return {
    ok: true,
    value: {
      location,
      category,
      note,
      reported_day: parsedDay.iso,
      status: 'reported',
      done_day: null,
    },
  };
}

export function validatePatchMaintenanceStatus(body = {}, existing = {}, { todayWib = wibToday() } = {}) {
  const status = typeof body.status === 'string' ? body.status.trim() : '';
  if (!MAINTENANCE_STATUSES.includes(status)) {
    return { ok: false, message: 'Status perawatan harus reported, in_progress, atau done.' };
  }

  const reportedDay = String(existing.reported_day || '').slice(0, 10);

  if (status !== 'done') {
    return { ok: true, value: { status, done_day: null } };
  }

  const rawDone = typeof body.done_day === 'string' ? body.done_day.trim() : '';
  const parsedDone = parseIsoDate(rawDone);
  if (!parsedDone) {
    return { ok: false, message: 'Tanggal selesai wajib berupa tanggal yang sah (YYYY-MM-DD).' };
  }
  if (reportedDay && parsedDone.iso < reportedDay) {
    return { ok: false, message: 'Tanggal selesai tidak boleh sebelum tanggal laporan.' };
  }
  if (parsedDone.iso > todayWib) {
    return { ok: false, message: 'Tanggal selesai tidak boleh melewati hari ini (WIB).' };
  }

  return { ok: true, value: { status: 'done', done_day: parsedDone.iso } };
}

export function summarizeMaintenanceForMonth(logs = [], month) {
  let reportedCount = 0;
  let doneCount = 0;
  let pendingCount = 0;
  const durations = [];
  const byCategoryMap = new Map();

  for (const log of logs) {
    const reportedDay = String(log.reported_day || '').slice(0, 10);
    const doneDay = log.done_day ? String(log.done_day).slice(0, 10) : null;

    if (log.status !== 'done') {
      pendingCount += 1;
    }

    if (reportedDay >= month.start && reportedDay <= month.end) {
      reportedCount += 1;
    }

    if (log.status === 'done' && doneDay && doneDay >= month.start && doneDay <= month.end) {
      doneCount += 1;
      const days = Math.max(0, diffWibDays(reportedDay, doneDay));
      durations.push(days);
      const cat = MAINTENANCE_CATEGORY_LABELS[log.category] ? log.category : 'other';
      const entry = byCategoryMap.get(cat) || { count: 0, totalDays: 0 };
      entry.count += 1;
      entry.totalDays += days;
      byCategoryMap.set(cat, entry);
    }
  }

  const avgDaysToDone =
    durations.length > 0
      ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
      : null;

  const byCategory = [...byCategoryMap.entries()]
    .map(([category, info]) => ({
      category,
      label: MAINTENANCE_CATEGORY_LABELS[category] || 'Lainnya',
      done_count: info.count,
      avg_days: Math.round((info.totalDays / info.count) * 10) / 10,
    }))
    .sort((a, b) => b.done_count - a.done_count || a.category.localeCompare(b.category));

  return {
    reported_count: reportedCount,
    done_count: doneCount,
    pending_count: pendingCount,
    avg_days_to_done: avgDaysToDone,
    by_category: byCategory,
  };
}
