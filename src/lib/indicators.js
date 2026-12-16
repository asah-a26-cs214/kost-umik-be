// Kalkulasi murni Indikator Usaha (/api/admin/indicators).
// Aritmetika kalender WIB (+07:00) tetap, tanpa ML, tanpa data pribadi.

import { parseIsoDate, wibToday } from './wibDate.js';
import {
  FILTER_USAGE_KEYS,
  FILTER_USAGE_LABELS,
  TRAFFIC_SOURCES,
  TRAFFIC_SOURCE_LABELS,
} from './trafficSource.js';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const INDICATOR_PERIOD_OPTIONS = [
  { value: '1-bulan', months: 1, label: 'Bulan ini' },
  { value: '3-bulan', months: 3, label: '3 bulan terakhir' },
  { value: '6-bulan', months: 6, label: '6 bulan terakhir' },
];

export const DEFAULT_PERIOD_MONTHS = 3;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toWibDateString(value) {
  if (!value) return null;
  if (typeof value === 'string' && parseIsoDate(value)) return value.trim();
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function toWibIsoTimestamp(value) {
  if (!value) return '';
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  return `${new Date(ms + WIB_OFFSET_MS).toISOString().slice(0, 19)}+07:00`;
}

export function diffWibDays(startYmd, endYmd) {
  const s = Date.parse(`${startYmd}T12:00:00.000Z`);
  const e = Date.parse(`${endYmd}T12:00:00.000Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return Math.round((e - s) / DAY_MS);
}

export function addWibDays(ymd, days) {
  const ms = Date.parse(`${ymd}T12:00:00.000Z`);
  if (!Number.isFinite(ms)) return ymd;
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}

export function formatWibMonthLabel(ym) {
  const ms = Date.parse(`${ym}-01T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return ym;
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ms));
}

export function recentWibMonths(todayWib, months) {
  const year = Number(todayWib.slice(0, 4));
  const monthIdx = Number(todayWib.slice(5, 7)) - 1;
  const result = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(year, monthIdx - offset, 1));
    result.push(`${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`);
  }
  return result;
}

export function parseIndicatorFilter(raw = {}) {
  const houseRaw = typeof raw.rumah === 'string' ? raw.rumah.trim() : '';
  const acRaw = typeof raw.ac === 'string' ? raw.ac.trim() : '';
  const periodRaw = typeof raw.periode === 'string' ? raw.periode.trim() : '';

  const house = houseRaw === 'depan' || houseRaw === 'belakang' ? houseRaw : null;
  const ac = acRaw === 'ya' ? true : acRaw === 'tidak' ? false : null;
  const periodMonths =
    periodRaw === '1-bulan' ? 1 : periodRaw === '6-bulan' ? 6 : DEFAULT_PERIOD_MONTHS;

  return { house, ac, period_months: periodMonths };
}

function normalizeStatus(status) {
  if (status === 'available' || status === 'occupied') return status;
  return 'unconfirmed';
}

function isRealRoom(room) {
  return room?.data_source !== 'simulated';
}

function matchesRoomFilter(room, filter) {
  if (filter.house !== null && room.house !== filter.house) return false;
  if (filter.ac !== null && Boolean(room.has_ac) !== filter.ac) return false;
  return true;
}

function compareEventsAsc(a, b) {
  const ta = a.created_at ? String(a.created_at) : '';
  const tb = b.created_at ? String(b.created_at) : '';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return Number(a.id || 0) - Number(b.id || 0);
}

function applyEvent(state, ev) {
  if (ev.kind === 'created') {
    state.active = true;
    state.verified = false;
    state.status = 'unconfirmed';
  } else if (ev.kind === 'status') {
    state.status = normalizeStatus(ev.to_value);
  } else if (ev.kind === 'verified') {
    state.verified = ev.to_value === 'verified';
  } else if (ev.kind === 'active') {
    state.active = ev.to_value === 'active';
    if (state.active) state.status = 'unconfirmed';
  }
}

function inferInitialStateBeforeEvents(room, sortedEvents) {
  const state = {
    active: room.is_active !== false,
    verified: room.verification_status === 'verified',
    status: normalizeStatus(room.status),
  };
  for (let i = sortedEvents.length - 1; i >= 0; i -= 1) {
    const ev = sortedEvents[i];
    if (ev.kind === 'created') {
      state.active = true;
      state.verified = false;
      state.status = 'unconfirmed';
      break;
    }
    if (ev.kind === 'status' && ev.from_value != null) {
      state.status = normalizeStatus(ev.from_value);
    } else if (ev.kind === 'verified' && ev.from_value != null) {
      state.verified = ev.from_value === 'verified';
    } else if (ev.kind === 'active' && ev.from_value != null) {
      state.active = ev.from_value === 'active';
    }
  }
  return state;
}

export function computeVacantSinceWib(room, sortedEvents) {
  let streakAt = room.updated_at || null;
  for (let i = sortedEvents.length - 1; i >= 0; i -= 1) {
    const ev = sortedEvents[i];
    if (ev.kind === 'status') {
      if (normalizeStatus(ev.to_value) === 'available') {
        streakAt = ev.created_at || streakAt;
        if (ev.from_value == null || normalizeStatus(ev.from_value) !== 'available') {
          break;
        }
      } else {
        break;
      }
    } else if ((ev.kind === 'active' && ev.to_value === 'active') || ev.kind === 'created') {
      break;
    }
  }
  return toWibDateString(streakAt);
}

export function computeOccupancyIndicators(rooms, statusEvents, filter, now = new Date()) {
  const todayWib = wibToday(now);
  const monthKeys = recentWibMonths(todayWib, filter.period_months);
  const buckets = new Map(
    monthKeys.map((k) => [k, { occupied_days: 0, available_days: 0, unconfirmed_days: 0 }]),
  );

  const eventsByRoom = new Map();
  for (const ev of statusEvents || []) {
    if (ev.is_demo) continue;
    const list = eventsByRoom.get(ev.room_id) || [];
    list.push(ev);
    eventsByRoom.set(ev.room_id, list);
  }
  for (const list of eventsByRoom.values()) {
    list.sort(compareEventsAsc);
  }

  const realRooms = (rooms || []).filter(isRealRoom);
  const hasAnyRealVerifiedCurrently = realRooms.some(
    (r) => r.is_active !== false && r.verification_status === 'verified',
  );
  const filteredRealRooms = realRooms.filter((r) => matchesRoomFilter(r, filter));

  let dataRecordedSince = null;
  let totalVerifiedAll = 0;
  let totalVerifiedFiltered = 0;
  const vacantRooms = [];

  for (const room of realRooms) {
    const matches = matchesRoomFilter(room, filter);
    const roomEvents = eventsByRoom.get(room.id) || [];

    let firstRecordedDate = null;
    if (roomEvents.length > 0) {
      const earliestEventDate = toWibDateString(roomEvents[0].created_at);
      const updatedDate = toWibDateString(room.updated_at);
      if (roomEvents[0].kind === 'created') {
        firstRecordedDate = earliestEventDate;
      } else if (earliestEventDate && updatedDate) {
        firstRecordedDate = updatedDate < earliestEventDate ? updatedDate : earliestEventDate;
      } else {
        firstRecordedDate = earliestEventDate || updatedDate;
      }
    } else {
      firstRecordedDate = toWibDateString(room.updated_at);
    }

    if (firstRecordedDate && firstRecordedDate <= todayWib) {
      const state = inferInitialStateBeforeEvents(room, roomEvents);
      let evIdx = 0;
      const totalDays = diffWibDays(firstRecordedDate, todayWib);

      for (let offset = 0; offset <= totalDays; offset += 1) {
        const day = addWibDays(firstRecordedDate, offset);
        while (evIdx < roomEvents.length) {
          const evDay = toWibDateString(roomEvents[evIdx].created_at);
          if (evDay && evDay <= day) {
            applyEvent(state, roomEvents[evIdx]);
            evIdx += 1;
          } else {
            break;
          }
        }

        if (!state.active || !state.verified) continue;
        totalVerifiedAll += 1;

        if (!matches) continue;
        totalVerifiedFiltered += 1;
        if (dataRecordedSince === null || day < dataRecordedSince) {
          dataRecordedSince = day;
        }

        const bucket = buckets.get(day.slice(0, 7));
        if (!bucket) continue;
        if (state.status === 'occupied') bucket.occupied_days += 1;
        else if (state.status === 'available') bucket.available_days += 1;
        else bucket.unconfirmed_days += 1;
      }
    }

    if (
      matches &&
      room.is_active !== false &&
      room.verification_status === 'verified' &&
      normalizeStatus(room.status) === 'available'
    ) {
      const vacantSinceWib = computeVacantSinceWib(room, roomEvents);
      const vacantDays =
        vacantSinceWib !== null ? Math.max(0, diffWibDays(vacantSinceWib, todayWib)) : null;
      vacantRooms.push({
        code: room.code,
        room_type: room.room_type,
        house: room.house,
        has_ac: Boolean(room.has_ac),
        vacant_since_wib: vacantSinceWib,
        vacant_days: vacantDays,
      });
    }
  }

  vacantRooms.sort((a, b) => {
    const da = a.vacant_days ?? -1;
    const db = b.vacant_days ?? -1;
    if (db !== da) return db - da;
    return String(a.code).localeCompare(String(b.code));
  });

  const months = monthKeys.map((monthKey) => {
    const bucket = buckets.get(monthKey);
    const denom = bucket.occupied_days + bucket.available_days;
    return {
      month_key: monthKey,
      month_label: formatWibMonthLabel(monthKey),
      occupied_days: bucket.occupied_days,
      available_days: bucket.available_days,
      unconfirmed_days: bucket.unconfirmed_days,
      occupancy_rate: denom > 0 ? bucket.occupied_days / denom : null,
    };
  });

  return {
    has_real_verified_rooms: hasAnyRealVerifiedCurrently || totalVerifiedAll > 0,
    has_matching_rooms:
      filteredRealRooms.some((r) => r.is_active !== false && r.verification_status === 'verified') ||
      totalVerifiedFiltered > 0,
    data_recorded_since: dataRecordedSince,
    months,
    vacant_rooms: vacantRooms,
    longest_vacant_room: vacantRooms.length > 0 ? vacantRooms[0] : null,
  };
}

export function summarizeTraffic30d(visitMetricRows, waClickRows, period) {
  const visitsBySource = { poster: 0, bagikan: 0, tautan: 0, langsung: 0 };
  const clicksBySource = { poster: 0, bagikan: 0, tautan: 0, langsung: 0 };
  const filterCounts = { ac: 0, kmd: 0, rumah: 0, tersedia: 0 };

  for (const row of visitMetricRows || []) {
    const count = Number(row.count || 0);
    if (!Number.isFinite(count) || count <= 0) continue;
    if (typeof row.metric === 'string' && row.metric.startsWith('visit_')) {
      const src = row.metric.slice('visit_'.length);
      if (TRAFFIC_SOURCES.includes(src)) visitsBySource[src] += count;
    } else if (typeof row.metric === 'string' && row.metric.startsWith('filter_')) {
      const key = row.metric.slice('filter_'.length);
      if (FILTER_USAGE_KEYS.includes(key)) filterCounts[key] += count;
    }
  }

  for (const row of waClickRows || []) {
    const src = TRAFFIC_SOURCES.includes(row.source) ? row.source : 'langsung';
    clicksBySource[src] += Number(row.clicks || 0);
  }

  const bySource = TRAFFIC_SOURCES.map((source) => {
    const visits = visitsBySource[source];
    const clicks = clicksBySource[source];
    return {
      source,
      label: TRAFFIC_SOURCE_LABELS[source],
      visits,
      wa_clicks: clicks,
      clicks_per_visit: visits > 0 ? clicks / visits : null,
    };
  });

  const filterUsage = FILTER_USAGE_KEYS.map((key) => ({
    key,
    label: FILTER_USAGE_LABELS[key],
    count: filterCounts[key],
  }));

  return {
    period,
    by_source: bySource,
    total_visits: bySource.reduce((s, r) => s + r.visits, 0),
    total_wa_clicks: bySource.reduce((s, r) => s + r.wa_clicks, 0),
    filter_usage: filterUsage,
  };
}

const INTENT_LABELS = {
  tanya_ketersediaan: 'Ketersediaan & harga kamar',
  banding_kamar: 'Perbandingan kamar',
  rekomendasi_kamar: 'Rekomendasi kamar',
  rag: 'Info kost & aturan (KB)',
  keluhan: 'Keluhan / bantuan pengelola',
  di_luar_konteks: 'Di luar cakupan kost',
  fallback: 'Fallback / dialihkan',
};

export function summarizeChat30d(chatEvents, period) {
  let answeredCount = 0;
  let fallbackCount = 0;
  const intentCounts = new Map();
  const unansweredByIntent = new Map();

  for (const ev of chatEvents || []) {
    const intentKey = ev.intent && String(ev.intent).trim() ? String(ev.intent).trim() : 'lainnya';
    intentCounts.set(intentKey, (intentCounts.get(intentKey) || 0) + 1);

    const isFallback = Boolean(ev.is_fallback || ev.source_type === 'fallback');
    const isPartial = ev.source_type === 'partial';

    if (isFallback) {
      fallbackCount += 1;
      const bucket = unansweredByIntent.get(intentKey) || {
        no_info: 0,
        partial: 0,
        handed_off: 0,
      };
      if (intentKey === 'keluhan' || intentKey === 'di_luar_konteks') {
        bucket.handed_off += 1;
      } else {
        bucket.no_info += 1;
      }
      unansweredByIntent.set(intentKey, bucket);
    } else {
      answeredCount += 1;
      if (isPartial) {
        const bucket = unansweredByIntent.get(intentKey) || {
          no_info: 0,
          partial: 0,
          handed_off: 0,
        };
        bucket.partial += 1;
        unansweredByIntent.set(intentKey, bucket);
      }
    }
  }

  const totalQuestions = answeredCount + fallbackCount;
  const byIntent = [...intentCounts.entries()]
    .map(([intent, count]) => ({
      intent,
      label: INTENT_LABELS[intent] || intent,
      count,
    }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.intent.localeCompare(b.intent)));

  const unansweredTopics = [...unansweredByIntent.entries()]
    .map(([intent, counts]) => ({
      intent,
      label: INTENT_LABELS[intent] || intent,
      no_info: counts.no_info,
      partial: counts.partial,
      handed_off: counts.handed_off,
      total: counts.no_info + counts.partial + counts.handed_off,
    }))
    .sort((a, b) => (b.total !== a.total ? b.total - a.total : a.intent.localeCompare(b.intent)));

  return {
    period,
    total_questions: totalQuestions,
    answered_count: answeredCount,
    fallback_count: fallbackCount,
    answered_rate: totalQuestions > 0 ? answeredCount / totalQuestions : null,
    fallback_rate: totalQuestions > 0 ? fallbackCount / totalQuestions : null,
    by_intent: byIntent,
    unanswered_topics: unansweredTopics,
  };
}
