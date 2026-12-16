// Pembangun berkas CSV UTF-8 RFC 4180 (LF) untuk GET /api/admin/indicators/export.
// Nol data pribadi penghuni maupun pengelola.

import { toWibDateString, toWibIsoTimestamp } from './indicators.js';
import { FILTER_USAGE_KEYS, TRAFFIC_SOURCES } from './trafficSource.js';

export const CSV_STATUS_HEADER = 'kode,rumah,ac,jenis,dari,ke,tanggal_wib,simulasi,masa_uji_coba';
export const CSV_DAILY_HEADER = 'tanggal,sumber,kunjungan,klik,saringan,masa_uji_coba';
export const CSV_DAILY_FILTER_ROW_SOURCE = 'saringan_harian';
export const CSV_NOTE_KIND = 'keterangan';

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function csvRow(cells) {
  return cells.map(csvEscape).join(',');
}

export function trialFlagForDay(dayWib, officialDataFrom) {
  if (!officialDataFrom || !dayWib) return '';
  return dayWib < officialDataFrom ? 'ya' : 'tidak';
}

export function buildStatusHistoryCsv(events, rooms, officialDataFrom = null) {
  const roomById = new Map((rooms || []).map((r) => [r.id, r]));
  const kept = (events || []).filter((ev) => roomById.has(ev.room_id));
  const skipped = (events || []).length - kept.length;

  const sorted = [...kept].sort((a, b) => {
    const ta = a.created_at ? String(a.created_at) : '';
    const tb = b.created_at ? String(b.created_at) : '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    const ca = roomById.get(a.room_id)?.code || a.room_code || '';
    const cb = roomById.get(b.room_id)?.code || b.room_code || '';
    if (ca !== cb) return ca.localeCompare(cb);
    return Number(a.id || 0) - Number(b.id || 0);
  });

  const lines = [CSV_STATUS_HEADER];
  for (const ev of sorted) {
    const room = roomById.get(ev.room_id);
    const dayWib = toWibDateString(ev.created_at);
    lines.push(
      csvRow([
        room?.code || ev.room_code || '',
        room?.house || '',
        room ? (room.has_ac ? 'ya' : 'tidak') : '',
        ev.kind,
        ev.from_value ?? '',
        ev.to_value,
        toWibIsoTimestamp(ev.created_at),
        ev.is_demo ? 'ya' : 'tidak',
        trialFlagForDay(dayWib, officialDataFrom),
      ]),
    );
  }

  if (skipped > 0) {
    lines.push(
      csvRow([
        '',
        '',
        '',
        CSV_NOTE_KIND,
        '',
        `${skipped} baris riwayat dilewati karena kamarnya sudah dihapus`,
        '',
        '',
        '',
      ]),
    );
  }

  return `${lines.join('\n')}\n`;
}

export function buildDailyRecapCsv(visitMetricRows, waClickDailyRows, officialDataFrom = null) {
  const visitByDay = new Map();
  const filterByDay = new Map();
  const clickByDay = new Map();

  for (const row of visitMetricRows || []) {
    const day = row.day_wib;
    if (!day) continue;
    const count = Math.max(0, Number(row.count || 0));
    if (typeof row.metric === 'string' && row.metric.startsWith('visit_')) {
      const src = row.metric.slice('visit_'.length);
      if (TRAFFIC_SOURCES.includes(src)) {
        const map = visitByDay.get(day) || {};
        map[src] = (map[src] || 0) + count;
        visitByDay.set(day, map);
      }
    } else if (typeof row.metric === 'string' && row.metric.startsWith('filter_')) {
      const key = row.metric.slice('filter_'.length);
      if (FILTER_USAGE_KEYS.includes(key)) {
        const map = filterByDay.get(day) || {};
        map[key] = (map[key] || 0) + count;
        filterByDay.set(day, map);
      }
    }
  }

  for (const row of waClickDailyRows || []) {
    const day = row.day_wib;
    if (!day) continue;
    const src = TRAFFIC_SOURCES.includes(row.source) ? row.source : 'langsung';
    const map = clickByDay.get(day) || {};
    map[src] = (map[src] || 0) + Math.max(0, Number(row.clicks || 0));
    clickByDay.set(day, map);
  }

  const allDays = [
    ...new Set([...visitByDay.keys(), ...filterByDay.keys(), ...clickByDay.keys()]),
  ].sort();

  const lines = [CSV_DAILY_HEADER];
  for (const day of allDays) {
    const visits = visitByDay.get(day) || {};
    const clicks = clickByDay.get(day) || {};
    const filters = filterByDay.get(day) || {};
    const trial = trialFlagForDay(day, officialDataFrom);

    for (const source of TRAFFIC_SOURCES) {
      lines.push(csvRow([day, source, visits[source] || 0, clicks[source] || 0, '', trial]));
    }

    const filterParts = FILTER_USAGE_KEYS.map((key) => `${key}=${filters[key] || 0}`).join(';');
    lines.push(csvRow([day, CSV_DAILY_FILTER_ROW_SOURCE, '', '', filterParts, trial]));
  }

  return `${lines.join('\n')}\n`;
}
