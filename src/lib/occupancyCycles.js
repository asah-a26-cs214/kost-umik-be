// Kalkulasi murni Siklus Hunian per kamar (/api/admin/indicators/occupancy-cycles).
// Semantik akhir hari WIB (+07:00), tanpa identitas penghuni, tanpa biaya, tanpa ML.

import { parseIsoDate, wibToday } from './wibDate.js';
import { addWibDays, diffWibDays, toWibDateString } from './indicators.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Tanggal ulang tahun 1 tahun sebelum todayWib (29 Feb -> 28 Feb bila tahun lalu bukan kabisat). */
export function anniversaryOneYearAgo(todayWib) {
  const parsed = parseIsoDate(todayWib);
  if (!parsed) return todayWib;
  const prevYear = parsed.year - 1;
  const day = parsed.month === 2 && parsed.day === 29 && !isLeapYear(prevYear) ? 28 : parsed.day;
  return `${prevYear}-${pad2(parsed.month)}-${pad2(day)}`;
}

/**
 * Menentukan jendela pengamatan 1 tahun berjalan sampai akhir kemarin (WIB).
 * - Jika officialDataFrom kosong: status 'ready', trial = true ("Masa uji coba").
 * - Jika officialDataFrom >= hari ini WIB: status 'waiting' (belum ada hari resmi selesai).
 */
export function cycleWindow(now = new Date(), officialDataFrom = null) {
  const today = wibToday(now);
  const end = addWibDays(today, -1);
  const anniversary = anniversaryOneYearAgo(today);
  const yearDays = diffWibDays(anniversary, today);

  const normalizedOfficial =
    typeof officialDataFrom === 'string' && officialDataFrom.trim() !== ''
      ? officialDataFrom.trim()
      : null;

  if (normalizedOfficial !== null) {
    const parsed = parseIsoDate(normalizedOfficial);
    if (!parsed) {
      return {
        status: 'invalid',
        today,
        official_data_from: normalizedOfficial,
        message: 'Tanggal mulai data resmi di Profil kost tidak sah.',
      };
    }
    if (parsed.iso >= today) {
      return {
        status: 'waiting',
        today,
        official_data_from: parsed.iso,
        message: 'Belum ada hari resmi yang selesai. Periksa lagi setelah pergantian hari WIB.',
      };
    }
    const start = parsed.iso > anniversary ? parsed.iso : anniversary;
    return {
      status: 'ready',
      start,
      end,
      today,
      year_days: yearDays,
      days: diffWibDays(start, end) + 1,
      trial: false,
      official_data_from: parsed.iso,
    };
  }

  return {
    status: 'ready',
    start: anniversary,
    end,
    today,
    year_days: yearDays,
    days: diffWibDays(anniversary, end) + 1,
    trial: true,
    official_data_from: null,
  };
}

function normalizeStatus(status) {
  if (status === 'available' || status === 'occupied') return status;
  return 'unconfirmed';
}

function compareEventsAsc(a, b) {
  const ta = a.created_at ? String(a.created_at) : '';
  const tb = b.created_at ? String(b.created_at) : '';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return Number(a.id || 0) - Number(b.id || 0);
}

function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  const avg = (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(avg * 10) / 10;
}

/**
 * Meringkas deret observasi akhir hari WIB menjadi metrik siklus hunian.
 * Satu siklus selesai = occupied -> (available >= 1 hari) -> occupied.
 * Hari unconfirmed atau tidak teramati (status === null) memutus rangkaian.
 */
export function summarizeCycleDays(observations, yearDays, trial) {
  const completed = [];
  let occupiedBefore = false;
  let ongoing = 0;
  let availableDays = 0;
  let unconfirmedDays = 0;
  let observedDays = 0;

  for (const obs of observations) {
    if (obs.status === null) {
      occupiedBefore = false;
      ongoing = 0;
      continue;
    }

    observedDays += 1;

    if (obs.status === 'occupied') {
      if (occupiedBefore && ongoing > 0) {
        completed.push(ongoing);
      }
      occupiedBefore = true;
      ongoing = 0;
    } else if (obs.status === 'available') {
      availableDays += 1;
      ongoing += 1;
    } else {
      unconfirmedDays += 1;
      occupiedBefore = false;
      ongoing = 0;
    }
  }

  return {
    observed_days: observedDays,
    available_days: availableDays,
    unconfirmed_days: unconfirmedDays,
    cycles: completed.length,
    completed_durations: completed,
    median_vacant_days: computeMedian(completed),
    ongoing_vacant_days: ongoing,
    ongoing_truncated: ongoing > 0 && !occupiedBefore,
    annual: !trial && observedDays === yearDays && unconfirmedDays === 0,
  };
}

function buildDailyObservations(room, roomEvents, period) {
  const sorted = [...roomEvents].sort(compareEventsAsc);
  const nonDemoEvents = sorted.filter((ev) => !ev.is_demo);

  if (nonDemoEvents.length === 0) {
    return {
      observations: [],
      observedDaySet: new Set(),
      reviewDays: [],
    };
  }

  const eventsByDay = new Map();
  for (const ev of sorted) {
    const day = toWibDateString(ev.created_at);
    if (!day) continue;
    if (!eventsByDay.has(day)) eventsByDay.set(day, []);
    eventsByDay.get(day).push(ev);
  }

  // Keadaan awal sebelum jendela: putar ulang event sebelum period.start.
  const firstNonDemoDay = toWibDateString(nonDemoEvents[0].created_at);
  let hasRealObservation = false;
  const state = {
    active: room.is_active !== false,
    verified: room.verification_status === 'verified',
    status: 'unconfirmed',
    simulatedBreak: false,
  };

  const applyOne = (ev) => {
    if (ev.is_demo) {
      // Isolasi simulasi: jangan bawa status simulasi ke hari berikutnya.
      state.simulatedBreak = true;
      return;
    }
    hasRealObservation = true;
    state.simulatedBreak = false;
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
  };

  for (const ev of sorted) {
    const day = toWibDateString(ev.created_at);
    if (!day || day >= period.start) break;
    applyOne(ev);
  }

  const observations = [];
  const observedDaySet = new Set();
  const reviewDays = [];

  for (let i = 0; i < period.days; i += 1) {
    const day = addWibDays(period.start, i);
    const dayEvents = eventsByDay.get(day) || [];

    let realStatusChangesToday = 0;
    for (const ev of dayEvents) {
      if (!ev.is_demo && ev.kind === 'status') {
        const fromVal = ev.from_value != null ? normalizeStatus(ev.from_value) : null;
        const toVal = normalizeStatus(ev.to_value);
        if (fromVal !== toVal) {
          realStatusChangesToday += 1;
        }
      }
      applyOne(ev);
    }

    if (realStatusChangesToday >= 2) {
      reviewDays.push(day);
    }

    const validObserved =
      hasRealObservation &&
      !state.simulatedBreak &&
      firstNonDemoDay !== null &&
      day >= firstNonDemoDay &&
      state.active &&
      state.verified;

    if (validObserved) {
      observations.push({ day, status: state.status });
      observedDaySet.add(day);
    } else {
      observations.push({ day, status: null });
    }
  }

  return { observations, observedDaySet, reviewDays };
}

function summarizeRoomMaintenance(roomCode, maintenanceLogs, observedDaySet) {
  if (!Array.isArray(maintenanceLogs) || maintenanceLogs.length === 0 || observedDaySet.size === 0) {
    return { maintenance_count: 0, repeated_categories: [] };
  }

  const byCategory = new Map();
  let total = 0;
  for (const log of maintenanceLogs) {
    if (log.location !== roomCode) continue;
    const reportedDay = toWibDateString(log.reported_day);
    if (!reportedDay || !observedDaySet.has(reportedDay)) continue;
    total += 1;
    const cat = String(log.category || 'other');
    byCategory.set(cat, (byCategory.get(cat) || 0) + 1);
  }

  const repeated = [...byCategory.entries()]
    .filter(([, count]) => count >= 2)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  return {
    maintenance_count: total,
    repeated_categories: repeated,
  };
}

/**
 * Menghitung ringkasan siklus hunian untuk semua kamar aktif terverifikasi non-simulasi.
 */
export function computeOccupancyCycles({
  rooms = [],
  statusEvents = [],
  maintenanceLogs = [],
  maintenanceConnected = false,
  officialDataFrom = null,
  now = new Date(),
} = {}) {
  const period = cycleWindow(now, officialDataFrom);
  if (period.status !== 'ready') {
    return {
      period,
      maintenance_connected: Boolean(maintenanceConnected),
      rows: [],
    };
  }

  const eligibleRooms = rooms.filter(
    (r) =>
      r?.data_source !== 'simulated' &&
      r?.is_active !== false &&
      r?.verification_status === 'verified',
  );

  const eventsByRoomId = new Map();
  for (const ev of statusEvents) {
    const key = Number(ev.room_id);
    if (!eventsByRoomId.has(key)) eventsByRoomId.set(key, []);
    eventsByRoomId.get(key).push(ev);
  }

  const rows = eligibleRooms.map((room) => {
    const roomEvents = eventsByRoomId.get(Number(room.id)) || [];
    const { observations, observedDaySet, reviewDays } = buildDailyObservations(
      room,
      roomEvents,
      period,
    );
    const summary = summarizeCycleDays(observations, period.year_days, period.trial);
    const maintenance = summarizeRoomMaintenance(room.code, maintenanceLogs, observedDaySet);

    return {
      room_id: room.id,
      code: room.code,
      room_type: room.room_type,
      house: room.house,
      has_ac: Boolean(room.has_ac),
      observed_days: summary.observed_days,
      available_days: summary.available_days,
      unconfirmed_days: summary.unconfirmed_days,
      cycles: summary.cycles,
      median_vacant_days: summary.median_vacant_days,
      ongoing_vacant_days: summary.ongoing_vacant_days,
      ongoing_truncated: summary.ongoing_truncated,
      annual: summary.annual,
      review_days: reviewDays,
      maintenance_count: maintenance.maintenance_count,
      repeated_categories: maintenance.repeated_categories,
    };
  });

  rows.sort(
    (a, b) =>
      b.repeated_categories.length - a.repeated_categories.length ||
      b.cycles - a.cycles ||
      b.available_days - a.available_days ||
      String(a.code).localeCompare(String(b.code), 'id'),
  );

  return {
    period,
    maintenance_connected: Boolean(maintenanceConnected),
    rows,
  };
}
