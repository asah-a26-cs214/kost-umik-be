// Kalkulasi murni Ringkasan Bulanan Pemilik (/api/admin/owner-summary).
// Menggunakan aritmetika kalender WIB (+07:00) tetap, tanpa uang/pembukuan, tanpa ML.

import { parseIsoDate, wibToday } from './wibDate.js';
import { TRAFFIC_SOURCES, TRAFFIC_SOURCE_LABELS } from './trafficSource.js';
import { summarizeMaintenanceForMonth } from './maintenance.js';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const MAX_LONGEST_VACANT = 3;

export const CHAT_SOURCE_LABELS = {
  dynamic_db: 'Dijawab dari data kamar',
  static_kb: 'Dijawab dari info kost',
  hybrid: 'Gabungan data kamar & info kost',
  fallback: 'Dialihkan ke pengelola / fallback',
};

const CHAT_SOURCE_ORDER = ['dynamic_db', 'static_kb', 'hybrid', 'fallback'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toWibDateString(value) {
  if (!value) return null;
  if (typeof value === 'string' && parseIsoDate(value)) {
    return value.trim();
  }
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + WIB_OFFSET_MS).toISOString().slice(0, 10);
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

function shiftMonth(month, delta) {
  const dt = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
}

function lastDayOfMonth(month) {
  return addWibDays(`${shiftMonth(month, 1)}-01`, -1);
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

export function parseSummaryMonth(rawMonth, now = new Date()) {
  const today = wibToday(now);
  const current = today.slice(0, 7);
  let month = current;
  let invalidRequested = false;

  if (typeof rawMonth === 'string' && rawMonth.trim() !== '') {
    const trimmed = rawMonth.trim();
    const match = MONTH_RE.exec(trimmed);
    const year = match ? Number(match[1]) : 0;
    const monthNum = match ? Number(match[2]) : 0;
    if (match && year >= 2000 && monthNum >= 1 && monthNum <= 12 && trimmed <= current) {
      month = trimmed;
    } else {
      invalidRequested = true;
    }
  }

  const isCurrent = month === current;
  const start = `${month}-01`;
  const end = lastDayOfMonth(month);
  const startUtcMs = Date.parse(`${start}T00:00:00.000Z`) - WIB_OFFSET_MS;
  const endExclusiveUtcMs = Date.parse(`${addWibDays(end, 1)}T00:00:00.000Z`) - WIB_OFFSET_MS;

  return {
    month,
    label: formatWibMonthLabel(month),
    start,
    end,
    reference_day: isCurrent ? today : end,
    is_current: isCurrent,
    invalid_requested: invalidRequested,
    previous: shiftMonth(month, -1),
    next: isCurrent ? null : shiftMonth(month, 1),
    startUtcIso: new Date(startUtcMs).toISOString(),
    endUtcExclusiveIso: new Date(endExclusiveUtcMs).toISOString(),
  };
}

export function trialStatusForMonth(month, officialDataFrom) {
  if (!officialDataFrom || !parseIsoDate(officialDataFrom)) return 'unset';
  if (month.end < officialDataFrom) return 'trial';
  if (month.start < officialDataFrom) return 'partial';
  return 'official';
}

function normalizeStatus(status) {
  if (status === 'available' || status === 'occupied') return status;
  return 'unconfirmed';
}

function isRealRoom(room) {
  return room?.data_source !== 'simulated';
}

function compareEventsAsc(a, b) {
  const ta = a.created_at ? String(a.created_at) : '';
  const tb = b.created_at ? String(b.created_at) : '';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return Number(a.id || 0) - Number(b.id || 0);
}

function applyStatusEvent(state, event) {
  if (event.kind === 'created') {
    state.active = true;
    state.verified = false;
    state.status = 'unconfirmed';
  } else if (event.kind === 'status') {
    state.status = normalizeStatus(event.to_value);
  } else if (event.kind === 'verified') {
    state.verified = event.to_value === 'verified';
  } else if (event.kind === 'active') {
    state.active = event.to_value === 'active';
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

function roomStateOnDay(room, sortedEvents, referenceDay) {
  let firstDay = null;
  if (sortedEvents.length > 0) {
    const earliestEventDay = toWibDateString(sortedEvents[0].created_at);
    const updatedDay = toWibDateString(room.updated_at);
    if (sortedEvents[0].kind === 'created') {
      firstDay = earliestEventDay;
    } else if (earliestEventDay && updatedDay) {
      firstDay = updatedDay < earliestEventDay ? updatedDay : earliestEventDay;
    } else {
      firstDay = earliestEventDay || updatedDay;
    }
  } else {
    firstDay = toWibDateString(room.updated_at);
  }

  if (!firstDay || firstDay > referenceDay) {
    return { counted: false, status: 'unconfirmed', vacantSince: null };
  }

  const state = inferInitialStateBeforeEvents(room, sortedEvents);
  let vacantSince = state.status === 'available' ? firstDay : null;

  for (const ev of sortedEvents) {
    const evDay = toWibDateString(ev.created_at);
    if (!evDay || evDay > referenceDay) break;
    const prevStatus = state.status;
    applyStatusEvent(state, ev);
    if (state.status === 'available' && prevStatus !== 'available') {
      vacantSince = evDay;
    } else if (state.status !== 'available') {
      vacantSince = null;
    }
  }

  if (!state.active || !state.verified) {
    return { counted: false, status: state.status, vacantSince: null };
  }

  return {
    counted: true,
    status: state.status,
    vacantSince: state.status === 'available' ? vacantSince || firstDay : null,
  };
}

export function buildOwnerActionBrief({
  month,
  officialDataFrom,
  roomsSummary,
  trafficRows,
  chatEvents,
  pendingMaintenanceCount = 0,
}) {
  if (!officialDataFrom || !parseIsoDate(officialDataFrom)) {
    return { state: 'unset', start: null, end: null, partial: false, actions: [] };
  }
  if (officialDataFrom > month.reference_day) {
    return { state: 'trial', start: null, end: null, partial: false, actions: [] };
  }

  const partial = officialDataFrom > month.start;
  const start = partial ? officialDataFrom : month.start;
  const end = month.reference_day;

  const actions = [];
  if (roomsSummary.unconfirmed > 0) {
    actions.push({ kind: 'unconfirmed', count: roomsSummary.unconfirmed });
  }
  if (pendingMaintenanceCount > 0) {
    actions.push({ kind: 'maintenance', count: pendingMaintenanceCount });
  }
  if (roomsSummary.available > 0 && actions.length < 3) {
    actions.push({ kind: 'promotion', count: roomsSummary.available });
  }

  if (actions.length < 3) {
    const fallbackChats = (chatEvents || []).filter(
      (e) =>
        e.day_wib &&
        e.day_wib >= start &&
        e.day_wib <= end &&
        (e.is_fallback || e.source_type === 'fallback'),
    ).length;

    if (fallbackChats > 0) {
      actions.push({ kind: 'faq', count: fallbackChats });
    } else {
      const totalVisits = trafficRows.reduce((sum, r) => sum + r.visits, 0);
      const totalClicks = trafficRows.reduce((sum, r) => sum + r.clicks, 0);
      if (totalVisits > 0 && totalClicks === 0) {
        actions.push({ kind: 'visitsWithoutClicks', count: totalVisits });
      }
    }
  }

  return { state: 'official', start, end, partial, actions: actions.slice(0, 3) };
}

export function computeOwnerSummary(input, month) {
  const realRooms = (input.rooms || []).filter(isRealRoom);
  const realRoomIds = new Set(realRooms.map((r) => r.id));

  const eventsByRoom = new Map();
  for (const ev of input.statusEvents || []) {
    if (ev.is_demo) continue;
    const list = eventsByRoom.get(ev.room_id) || [];
    list.push(ev);
    eventsByRoom.set(ev.room_id, list);
  }
  for (const list of eventsByRoom.values()) {
    list.sort(compareEventsAsc);
  }

  const roomsSummary = { counted: 0, occupied: 0, available: 0, unconfirmed: 0 };
  const vacant = [];

  for (const room of realRooms) {
    const state = roomStateOnDay(room, eventsByRoom.get(room.id) || [], month.reference_day);
    if (!state.counted) continue;
    roomsSummary.counted += 1;
    if (state.status === 'occupied') {
      roomsSummary.occupied += 1;
    } else if (state.status === 'available') {
      roomsSummary.available += 1;
      if (state.vacantSince) {
        vacant.push({
          code: room.code,
          since: state.vacantSince,
          days: Math.max(0, diffWibDays(state.vacantSince, month.reference_day)),
        });
      }
    } else {
      roomsSummary.unconfirmed += 1;
    }
  }

  vacant.sort((a, b) => (b.days !== a.days ? b.days - a.days : a.code.localeCompare(b.code)));

  const movements = { move_ins: 0, move_outs: 0 };
  for (const [roomId, list] of eventsByRoom.entries()) {
    if (!realRoomIds.has(roomId)) continue;
    for (const ev of list) {
      if (ev.kind !== 'status') continue;
      const evDay = toWibDateString(ev.created_at);
      if (!evDay || evDay < month.start || evDay > month.end) continue;
      const from = ev.from_value ? normalizeStatus(ev.from_value) : null;
      const to = normalizeStatus(ev.to_value);
      if (to === 'occupied' && from !== 'occupied') movements.move_ins += 1;
      else if (from === 'occupied' && to !== 'occupied') movements.move_outs += 1;
    }
  }

  const visitBySource = { poster: 0, bagikan: 0, tautan: 0, langsung: 0 };
  for (const row of input.visitMetricRows || []) {
    if (!row.day_wib || row.day_wib < month.start || row.day_wib > month.end) continue;
    if (typeof row.metric === 'string' && row.metric.startsWith('visit_')) {
      const src = row.metric.slice('visit_'.length);
      if (TRAFFIC_SOURCES.includes(src)) {
        visitBySource[src] += Number(row.count || 0);
      }
    }
  }

  const clickBySource = { poster: 0, bagikan: 0, tautan: 0, langsung: 0 };
  for (const row of input.waClickRows || []) {
    const src = TRAFFIC_SOURCES.includes(row.source) ? row.source : 'langsung';
    clickBySource[src] += Number(row.clicks || 0);
  }

  const trafficRows = TRAFFIC_SOURCES.map((source) => ({
    source,
    label: TRAFFIC_SOURCE_LABELS[source],
    visits: visitBySource[source],
    clicks: clickBySource[source],
  }));

  const totalVisits = trafficRows.reduce((s, r) => s + r.visits, 0);
  const totalClicks = trafficRows.reduce((s, r) => s + r.clicks, 0);

  const chatCounts = new Map();
  let chatTotal = 0;
  for (const ev of input.chatEvents || []) {
    if (!ev.day_wib || ev.day_wib < month.start || ev.day_wib > month.end) continue;
    const key = CHAT_SOURCE_LABELS[ev.source_type] ? ev.source_type : 'fallback';
    chatCounts.set(key, (chatCounts.get(key) || 0) + 1);
    chatTotal += 1;
  }

  const chatRows = [...chatCounts.entries()]
    .map(([sourceType, count]) => ({
      source_type: sourceType,
      label: CHAT_SOURCE_LABELS[sourceType],
      count,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return CHAT_SOURCE_ORDER.indexOf(a.source_type) - CHAT_SOURCE_ORDER.indexOf(b.source_type);
    });

  const officialDataFrom = parseIsoDate(input.officialDataFrom || '')?.iso ?? null;
  const maintenanceSummary = summarizeMaintenanceForMonth(input.maintenanceLogs || [], month);

  return {
    month: {
      month: month.month,
      label: month.label,
      start: month.start,
      end: month.end,
      reference_day: month.reference_day,
      is_current: month.is_current,
      invalid_requested: month.invalid_requested,
      previous: month.previous,
      next: month.next,
    },
    official_data_from: officialDataFrom,
    trial: trialStatusForMonth(month, officialDataFrom),
    action_brief: buildOwnerActionBrief({
      month,
      officialDataFrom,
      roomsSummary,
      trafficRows,
      chatEvents: input.chatEvents || [],
      pendingMaintenanceCount: maintenanceSummary.pending_count,
    }),
    rooms: roomsSummary,
    movements,
    longest_vacant: vacant.slice(0, MAX_LONGEST_VACANT),
    traffic: {
      total_visits: totalVisits,
      total_clicks: totalClicks,
      rows: trafficRows,
    },
    chat: {
      total: chatTotal,
      rows: chatRows,
    },
    maintenance: maintenanceSummary,
  };
}
