import { Router } from 'express';
import { z } from 'zod';
import { query, withTx } from '../db.js';
import { ROOM_SELECT, mapRoom, fileUrl } from '../rooms.js';
import { HttpError } from '../errors.js';
import { getProperty } from '../property.js';
import { upload, checkImageSignature, storeUploadedFiles, removeStored } from '../lib/upload.js';
import { parseIsoDate, validateAvailableFrom, wibToday, wibWindow30Days } from '../lib/wibDate.js';
import {
  createFaqSchema,
  faqStatusPatchSchema,
  sortFaqEntries,
  updateFaqSchema,
} from '../lib/faq.js';
import { computeOwnerSummary, parseSummaryMonth } from '../lib/ownerSummary.js';
import {
  computeOccupancyIndicators,
  parseIndicatorFilter,
  summarizeChat30d,
  summarizeTraffic30d,
} from '../lib/indicators.js';
import { buildDailyRecapCsv, buildStatusHistoryCsv } from '../lib/indicatorsCsv.js';
import { computeOccupancyCycles } from '../lib/occupancyCycles.js';
import {
  computePromotionChannelComparison,
  evaluatePromotionChannelWindow,
} from '../lib/promotionChannels.js';
import {
  validateCreateMaintenance,
  validatePatchMaintenanceStatus,
} from '../lib/maintenance.js';
import { summarizeRoomCompleteness } from '../lib/roomCompleteness.js';
import { diffWibDays } from '../lib/indicators.js';
import {
  CHAT_ANSWER_RETENTION_DAYS,
  RECENT_CHAT_ANSWERS_LIMIT,
  formatChatAnswerRow,
} from '../lib/chatAnswers.js';

// Semua route di file ini sudah dilindungi requireAdmin di app.js

const r = Router();

const statusEnum = z.enum(['available', 'occupied', 'unconfirmed']);

const ROOM_LIMITS = {
  MIN_PRICE_MONTHLY: 1,
  MAX_PRICE_MONTHLY: 6_000_000,
  MAX_SIZE_M2: 10,
};

const roomFields = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Kode hanya boleh huruf, angka, dan tanda hubung'),
  room_type: z.string().trim().min(1).max(50),
  house: z.enum(['depan', 'belakang']),
  price_monthly: z
    .number()
    .int('Harga harus berupa bilangan bulat')
    .min(ROOM_LIMITS.MIN_PRICE_MONTHLY, 'Harga minimal Rp 1')
    .max(ROOM_LIMITS.MAX_PRICE_MONTHLY, 'Harga maksimal Rp 6.000.000'),
  has_ac: z.boolean().optional(),
  size_m2: z
    .number()
    .positive('Ukuran kamar harus lebih dari 0 m²')
    .max(ROOM_LIMITS.MAX_SIZE_M2, 'Ukuran kamar maksimal 10 m²')
    .nullable()
    .optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: statusEnum.optional(),
  available_from: z.string().trim().max(20).nullable().optional(),
  verification_status: z.enum(['draft', 'verified']).optional(),
  facility_ids: z.array(z.number().int().positive()).max(50).optional(),
});

const createRoomSchema = roomFields.required({
  code: true,
  room_type: true,
  house: true,
  price_monthly: true,
});

const updateRoomSchema = roomFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada data yang diubah' });

const UPDATABLE_COLUMNS = [
  'code',
  'room_type',
  'house',
  'price_monthly',
  'has_ac',
  'size_m2',
  'description',
  'status',
  'available_from',
  'verification_status',
];

function parseId(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'ID tidak valid');
  return n;
}

function mapDbError(err) {
  if (err.code === '23505') return new HttpError(422, 'Kode kamar sudah digunakan');
  if (err.code === '23503') return new HttpError(422, 'Fasilitas tidak dikenal');
  return err;
}

async function syncFacilities(client, roomId, facilityIds) {
  // Pertahankan relasi fasilitas bersama (scope = 'shared') agar data lama tidak dihapus.
  await client.query(
    `DELETE FROM room_facilities
     WHERE room_id = $1
       AND facility_id IN (SELECT id FROM facilities WHERE scope = 'room')`,
    [roomId],
  );
  if (facilityIds.length) {
    await client.query(
      `INSERT INTO room_facilities (room_id, facility_id)
       SELECT $1, f.id
       FROM facilities f
       WHERE f.id = ANY($2::int[]) AND f.scope = 'room'
       ON CONFLICT (room_id, facility_id) DO NOTHING`,
      [roomId, facilityIds],
    );
  }
}

async function fetchRoom(id) {
  const { rows } = await query(`${ROOM_SELECT} WHERE r.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');
  return mapRoom(rows[0], { admin: true });
}

async function recordStatusEvent(client, { roomId, roomCode, kind, fromValue = null, toValue }) {
  await client.query(
    `INSERT INTO room_status_events (room_id, room_code, kind, from_value, to_value)
     VALUES ($1, $2, $3, $4, $5)`,
    [roomId, roomCode, kind, fromValue, toValue],
  );
}

// GET /api/admin/owner-summary?bulan=YYYY-MM  (Ringkasan bulanan pemilik)
r.get('/owner-summary', async (req, res) => {
  const rawMonth = typeof req.query?.bulan === 'string' ? req.query.bulan : undefined;
  const month = parseSummaryMonth(rawMonth);

  const [
    { rows: rooms },
    { rows: statusEvents },
    { rows: visitMetricRows },
    { rows: waClickRows },
    { rows: chatEvents },
    { rows: maintenanceLogs },
    property,
  ] = await Promise.all([
    query(`
      SELECT id, code, status, is_active, verification_status, data_source, updated_at
      FROM rooms
      ORDER BY code ASC
    `),
    query(`
      SELECT id, room_id, room_code, kind, from_value, to_value, is_demo, created_at
      FROM room_status_events
      WHERE is_demo = false
      ORDER BY created_at ASC, id ASC
    `),
    query(
      `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, metric, count
       FROM catalog_daily_metrics
       WHERE day_wib >= $1::date AND day_wib <= $2::date`,
      [month.start, month.end],
    ),
    query(
      `SELECT COALESCE(e.source, 'langsung') AS source, COUNT(e.id)::int AS clicks
       FROM room_events e
       JOIN rooms r ON r.id = e.room_id
       WHERE e.event_type = 'wa_click'
         AND e.is_demo = false
         AND e.created_at >= $1
         AND e.created_at < $2
         AND r.is_active = true
         AND r.verification_status = 'verified'
       GROUP BY COALESCE(e.source, 'langsung')`,
      [month.startUtcIso, month.endUtcExclusiveIso],
    ),
    query(
      `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, intent, source_type, is_fallback, matched_rooms_count
       FROM chat_events
       WHERE day_wib >= $1::date AND day_wib <= $2::date`,
      [month.start, month.end],
    ),
    query(
      `SELECT id, location, category, to_char(reported_day, 'YYYY-MM-DD') AS reported_day,
              status, to_char(done_day, 'YYYY-MM-DD') AS done_day
       FROM maintenance_logs
       ORDER BY reported_day DESC, id DESC`,
    ),
    getProperty(),
  ]);

  const summary = computeOwnerSummary(
    {
      rooms,
      statusEvents,
      visitMetricRows,
      waClickRows,
      chatEvents,
      maintenanceLogs,
      officialDataFrom: property?.official_data_from ?? null,
    },
    month,
  );

  res.set('Cache-Control', 'no-store');
  res.json({ data: summary });
});

// GET /api/admin/indicators?rumah=&ac=&periode=  (Indikator usaha: keterisian, trafik 30h, chat 30h)
r.get('/indicators', async (req, res) => {
  const filter = parseIndicatorFilter(req.query || {});
  const now = new Date();
  const win30 = wibWindow30Days(now);
  const periodMeta = {
    start: win30.start,
    end: win30.end,
    days: win30.days,
    label: win30.label,
  };

  const [
    { rows: rooms },
    { rows: statusEvents },
    { rows: visitMetricRows },
    { rows: waClickRows },
    { rows: chatEvents },
    { rows: chatAnswers },
    property,
  ] = await Promise.all([
    query(`
      SELECT id, code, room_type, house, has_ac, status,
             is_active, verification_status, data_source, updated_at
      FROM rooms
      ORDER BY code ASC
    `),
    query(`
      SELECT id, room_id, room_code, kind, from_value, to_value, is_demo, created_at
      FROM room_status_events
      WHERE is_demo = false
      ORDER BY created_at ASC, id ASC
    `),
    query(
      `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, metric, count
       FROM catalog_daily_metrics
       WHERE day_wib >= $1::date AND day_wib <= $2::date`,
      [win30.start, win30.end],
    ),
    query(
      `SELECT COALESCE(e.source, 'langsung') AS source, COUNT(e.id)::int AS clicks
       FROM room_events e
       JOIN rooms r ON r.id = e.room_id
       WHERE e.event_type = 'wa_click'
         AND e.is_demo = false
         AND e.created_at >= $1
         AND e.created_at < $2
         AND r.is_active = true
         AND r.verification_status = 'verified'
       GROUP BY COALESCE(e.source, 'langsung')`,
      [win30.startUtcIso, win30.endUtcExclusiveIso],
    ),
    query(
      `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, intent, source_type, is_fallback
       FROM chat_events
       WHERE day_wib >= $1::date AND day_wib <= $2::date`,
      [win30.start, win30.end],
    ),
    query(
      `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, intent, source_type, is_fallback, confidence
       FROM chat_answers
       WHERE day_wib >= $1::date
         AND day_wib <= $2::date
         AND created_at >= now() - ($3::int * INTERVAL '1 day')`,
      [win30.start, win30.end, CHAT_ANSWER_RETENTION_DAYS],
    ),
    getProperty(),
  ]);

  const channelWindow = evaluatePromotionChannelWindow(property?.official_data_from ?? null, now);
  let promotionChannels;
  if (channelWindow.state === 'ready') {
    const startUtcIso = new Date(`${channelWindow.previous.start}T00:00:00+07:00`).toISOString();
    const endExclusiveUtcIso = new Date(
      Date.parse(`${channelWindow.latest.end}T00:00:00+07:00`) + 24 * 60 * 60 * 1000,
    ).toISOString();
    const [{ rows: channelVisitRows }, { rows: channelWaRows }] = await Promise.all([
      query(
        `SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, metric, count
         FROM catalog_daily_metrics
         WHERE day_wib >= $1::date AND day_wib <= $2::date
           AND metric LIKE 'visit_src_%'`,
        [channelWindow.previous.start, channelWindow.latest.end],
      ),
      query(
        `SELECT to_char(e.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day_wib,
                COALESCE(e.source, 'langsung') AS source,
                COUNT(e.id)::int AS clicks
         FROM room_events e
         JOIN rooms r ON r.id = e.room_id
         WHERE e.event_type = 'wa_click'
           AND e.is_demo = false
           AND e.created_at >= $1
           AND e.created_at < $2
           AND r.is_active = true
           AND r.verification_status = 'verified'
         GROUP BY 1, 2`,
        [startUtcIso, endExclusiveUtcIso],
      ),
    ]);
    promotionChannels = computePromotionChannelComparison({
      windowInfo: channelWindow,
      visitMetricRows: channelVisitRows,
      waClickDailyRows: channelWaRows,
    });
  } else {
    promotionChannels = computePromotionChannelComparison({ windowInfo: channelWindow });
  }

  res.set('Cache-Control', 'no-store');
  res.json({
    data: {
      filter,
      occupancy: computeOccupancyIndicators(rooms, statusEvents, filter, now),
      traffic: summarizeTraffic30d(visitMetricRows, waClickRows, periodMeta),
      chat: summarizeChat30d(chatEvents, periodMeta, { chatAnswers }),
      promotion_channels: promotionChannels,
    },
  });
});

// GET /api/admin/chat-answers  (50 riwayat jawaban chatbot tersamar terbaru, retensi 90 hari)
r.get('/chat-answers', async (_req, res) => {
  try {
    await query(
      `DELETE FROM chat_answers WHERE created_at < now() - ($1::int * INTERVAL '1 day')`,
      [CHAT_ANSWER_RETENTION_DAYS],
    );
  } catch {
    console.warn('[chat-answers] gagal membersihkan baris kedaluwarsa.');
  }

  const { rows } = await query(
    `SELECT id, answer_text, intent, source_type, is_fallback, confidence,
            to_char(day_wib, 'YYYY-MM-DD') AS day_wib, created_at
     FROM chat_answers
     WHERE created_at >= now() - ($1::int * INTERVAL '1 day')
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [CHAT_ANSWER_RETENTION_DAYS, RECENT_CHAT_ANSWERS_LIMIT],
  );

  const answers = rows.map(formatChatAnswerRow).filter(Boolean);
  const fallbackCount = answers.filter((item) => item.is_fallback).length;

  res.set('Cache-Control', 'no-store');
  res.json({
    data: answers,
    meta: {
      limit: RECENT_CHAT_ANSWERS_LIMIT,
      retention_days: CHAT_ANSWER_RETENTION_DAYS,
      total_returned: answers.length,
      fallback_count: fallbackCount,
    },
  });
});

// GET /api/admin/indicators/occupancy-cycles  (Siklus hunian 1 tahun berjalan sampai akhir kemarin WIB)
r.get('/indicators/occupancy-cycles', async (_req, res) => {
  const now = new Date();
  const [{ rows: rooms }, { rows: statusEvents }, { rows: maintenanceLogs }, property] =
    await Promise.all([
      query(`
        SELECT id, code, room_type, house, has_ac, status,
               is_active, verification_status, data_source, updated_at
        FROM rooms
        ORDER BY code ASC
      `),
      query(`
        SELECT id, room_id, room_code, kind, from_value, to_value, is_demo, created_at
        FROM room_status_events
        ORDER BY created_at ASC, id ASC
      `),
      query(`
        SELECT id, location, category, to_char(reported_day, 'YYYY-MM-DD') AS reported_day, status
        FROM maintenance_logs
        ORDER BY reported_day ASC, id ASC
      `),
      getProperty(),
    ]);

  const data = computeOccupancyCycles({
    rooms,
    statusEvents,
    maintenanceLogs,
    maintenanceConnected: true,
    officialDataFrom: property?.official_data_from ?? null,
    now,
  });

  res.set('Cache-Control', 'no-store');
  res.json({ data });
});

// GET /api/admin/indicators/export?jenis=status|harian  (Unduh CSV UTF-8 RFC 4180, nol PII)
r.get('/indicators/export', async (req, res) => {
  const jenis = typeof req.query?.jenis === 'string' ? req.query.jenis.trim() : '';
  if (jenis !== 'status' && jenis !== 'harian') {
    throw new HttpError(422, 'Parameter jenis harus bernilai status atau harian.');
  }

  const today = wibToday();
  const { rows: propRows } = await query(
    "SELECT to_char(official_data_from, 'YYYY-MM-DD') AS official_data_from FROM property_settings WHERE id = 1",
  );
  const officialDataFrom = propRows[0]?.official_data_from ?? null;

  let csvBody;
  let filename;

  if (jenis === 'status') {
    const [{ rows: events }, { rows: rooms }] = await Promise.all([
      query(`
        SELECT id, room_id, room_code, kind, from_value, to_value, is_demo, created_at
        FROM room_status_events
        ORDER BY created_at ASC, id ASC
      `),
      query('SELECT id, code, house, has_ac FROM rooms ORDER BY code ASC'),
    ]);
    csvBody = buildStatusHistoryCsv(events, rooms, officialDataFrom);
    filename = `kost-umik-susi-riwayat-status-${today}.csv`;
  } else {
    const [{ rows: visitMetricRows }, { rows: waClickDailyRows }] = await Promise.all([
      query(`
        SELECT to_char(day_wib, 'YYYY-MM-DD') AS day_wib, metric, count
        FROM catalog_daily_metrics
        ORDER BY day_wib ASC, metric ASC
      `),
      query(`
        SELECT to_char(e.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day_wib,
               COALESCE(e.source, 'langsung') AS source,
               COUNT(e.id)::int AS clicks
        FROM room_events e
        JOIN rooms r ON r.id = e.room_id
        WHERE e.event_type = 'wa_click'
          AND e.is_demo = false
          AND r.is_active = true
          AND r.verification_status = 'verified'
        GROUP BY 1, 2
        ORDER BY 1 ASC, 2 ASC
      `),
    ]);
    csvBody = buildDailyRecapCsv(visitMetricRows, waClickDailyRows, officialDataFrom);
    filename = `kost-umik-susi-rekap-harian-${today}.csv`;
  }

  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.status(200).send(csvBody);
});

// GET /api/admin/summary  (dashboard ringkasan, FR-15 + klik WA 30 hari + pengingat tanggal lewat)
r.get('/summary', async (_req, res) => {
  const todayWib = wibToday();
  const win30 = wibWindow30Days();

  const [
    { rows: [summary] },
    { rows: unconfirmedRooms },
    { rows: overdueRooms },
    { rows: [waClicksRow] },
    { rows: [faqDraftRow] },
    { rows: pendingMaintenanceRows },
    { rows: completenessRows },
  ] = await Promise.all([
    query(`
      SELECT
        COUNT(*) FILTER (WHERE is_active)::int                             AS total_active,
        COUNT(*) FILTER (
          WHERE is_active AND verification_status = 'verified' AND status = 'available'
        )::int                                                             AS available,
        COUNT(*) FILTER (
          WHERE is_active AND verification_status = 'verified' AND status = 'occupied'
        )::int                                                             AS occupied,
        COUNT(*) FILTER (
          WHERE is_active AND (
            verification_status IS DISTINCT FROM 'verified'
            OR status IS NULL
            OR status NOT IN ('available', 'occupied')
          )
        )::int                                                             AS unconfirmed,
        MAX(updated_at)                                                    AS last_updated
      FROM rooms`),
    query(`
      SELECT code, room_type, status, verification_status
      FROM rooms
      WHERE is_active
        AND (
          verification_status IS DISTINCT FROM 'verified'
          OR status IS NULL
          OR status NOT IN ('available', 'occupied')
        )
      ORDER BY code`),
    query(
      `SELECT id, code, room_type, to_char(available_from, 'YYYY-MM-DD') AS available_from
       FROM rooms
       WHERE is_active = true
         AND status = 'occupied'
         AND available_from IS NOT NULL
         AND available_from < $1::date
       ORDER BY available_from ASC, code ASC`,
      [todayWib],
    ),
    query(
      `SELECT COUNT(e.id)::int AS total
       FROM room_events e
       JOIN rooms r ON r.id = e.room_id
       WHERE e.event_type = 'wa_click'
         AND e.is_demo = false
         AND e.created_at >= $1
         AND e.created_at < $2
         AND r.is_active = true
         AND r.verification_status = 'verified'`,
      [win30.startUtcIso, win30.endUtcExclusiveIso],
    ),
    query(
      `SELECT COUNT(*)::int AS draft_count
       FROM faq_entries
       WHERE active = true AND status = 'draft'`,
    ),
    query(
      `SELECT id, location, category, status, to_char(reported_day, 'YYYY-MM-DD') AS reported_day
       FROM maintenance_logs
       WHERE status <> 'done'
       ORDER BY reported_day ASC, created_at ASC, id ASC`,
    ),
    query(
      `SELECT r.id, r.code, r.room_type, r.is_active, r.verification_status, r.data_source,
              r.size_m2, r.updated_at,
              (SELECT COUNT(*)::int FROM room_photos rp WHERE rp.room_id = r.id) AS photo_count,
              (
                SELECT COUNT(*)::int
                FROM room_facilities rf
                JOIN facilities f ON f.id = rf.facility_id
                WHERE rf.room_id = r.id AND f.scope = 'room'
              ) AS facility_count
       FROM rooms r
       WHERE r.is_active = true
       ORDER BY r.code ASC`,
    ),
  ]);

  const pendingMaintenance = {
    total: pendingMaintenanceRows.length,
    oldest: pendingMaintenanceRows.slice(0, 3).map((row) => ({
      id: row.id,
      location: row.location,
      category: row.category,
      status: row.status,
      reported_day: row.reported_day,
      open_days: Math.max(0, diffWibDays(row.reported_day, todayWib)),
    })),
  };

  const incompleteRooms = summarizeRoomCompleteness(completenessRows, new Date());

  res.json({
    data: summary,
    unconfirmed_rooms: unconfirmedRooms,
    overdue_available_rooms: overdueRooms,
    wa_clicks_30d: {
      total: waClicksRow?.total ?? 0,
      period: win30.label,
      period_start: win30.start,
      period_end: win30.end,
    },
    faq_draft_count: faqDraftRow?.draft_count ?? 0,
    pending_maintenance: pendingMaintenance,
    incomplete_rooms: incompleteRooms,
  });
});

// GET /api/admin/facilities (hanya fasilitas kamar; fasilitas bersama dikelola di profil kost)
r.get('/facilities', async (_req, res) => {
  const { rows } = await query("SELECT id, name, icon FROM facilities WHERE scope = 'room' ORDER BY name");
  res.json({ data: rows });
});

// GET /api/admin/rooms  (termasuk draft)
r.get('/rooms', async (_req, res) => {
  const { rows } = await query(`${ROOM_SELECT} ORDER BY r.code`);
  res.json({ data: rows.map((row) => mapRoom(row, { admin: true })) });
});

// POST /api/admin/rooms
r.post('/rooms', async (req, res) => {
  const body = createRoomSchema.parse(req.body);
  const nextStatus = body.status ?? 'unconfirmed';
  const availCheck = validateAvailableFrom(body.available_from ?? null, nextStatus);
  if (!availCheck.ok) throw new HttpError(422, availCheck.message);

  let roomId;
  try {
    roomId = await withTx(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO rooms
           (code, room_type, house, price_monthly, has_ac, size_m2, description,
            status, available_from, verification_status, data_source, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'admin', now())
         RETURNING id`,
        [
          body.code,
          body.room_type,
          body.house,
          body.price_monthly,
          body.has_ac ?? false,
          body.size_m2 ?? null,
          body.description ?? null,
          nextStatus,
          availCheck.value,
          body.verification_status ?? 'draft',
        ],
      );
      const id = rows[0].id;
      const verification = body.verification_status ?? 'draft';
      await recordStatusEvent(client, { roomId: id, roomCode: body.code, kind: 'created', toValue: 'created' });
      if (nextStatus !== 'unconfirmed') {
        await recordStatusEvent(client, {
          roomId: id,
          roomCode: body.code,
          kind: 'status',
          fromValue: 'unconfirmed',
          toValue: nextStatus,
        });
      }
      if (verification === 'verified') {
        await recordStatusEvent(client, {
          roomId: id,
          roomCode: body.code,
          kind: 'verified',
          fromValue: 'draft',
          toValue: 'verified',
        });
      }
      if (body.facility_ids) await syncFacilities(client, id, [...new Set(body.facility_ids)]);
      return id;
    });
  } catch (err) {
    throw mapDbError(err);
  }

  res.status(201).json({ data: await fetchRoom(roomId) });
});

// PUT /api/admin/rooms/:id
r.put('/rooms/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const body = updateRoomSchema.parse(req.body);

  try {
    await withTx(async (client) => {
      const { rows: existingRows } = await client.query(
        `SELECT code, status, verification_status, to_char(available_from, 'YYYY-MM-DD') AS available_from
         FROM rooms WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!existingRows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

      const prev = existingRows[0];
      const nextStatus = body.status ?? prev.status;
      const nextCode = body.code ?? prev.code;
      const effectiveBody = { ...body };

      if (body.available_from !== undefined) {
        const availCheck = validateAvailableFrom(body.available_from, nextStatus);
        if (!availCheck.ok) throw new HttpError(422, availCheck.message);
        effectiveBody.available_from = availCheck.value;
      } else if (body.status !== undefined && nextStatus !== 'occupied') {
        // Status selain occupied selalu mengosongkan available_from
        effectiveBody.available_from = null;
      }

      const sets = [];
      const params = [];
      for (const col of UPDATABLE_COLUMNS) {
        if (effectiveBody[col] !== undefined) {
          params.push(effectiveBody[col]);
          sets.push(`${col} = $${params.length}`);
        }
      }

      if (sets.length) {
        params.push(id);
        await client.query(
          `UPDATE rooms SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}`,
          params,
        );
      } else {
        await client.query('UPDATE rooms SET updated_at = now() WHERE id = $1', [id]);
      }

      if (body.facility_ids) await syncFacilities(client, id, [...new Set(body.facility_ids)]);

      if (body.status !== undefined && body.status !== prev.status) {
        await recordStatusEvent(client, {
          roomId: id,
          roomCode: nextCode,
          kind: 'status',
          fromValue: prev.status,
          toValue: body.status,
        });
      }
      if (body.verification_status !== undefined && body.verification_status !== prev.verification_status) {
        await recordStatusEvent(client, {
          roomId: id,
          roomCode: nextCode,
          kind: 'verified',
          fromValue: prev.verification_status,
          toValue: body.verification_status,
        });
      }
    });
  } catch (err) {
    throw mapDbError(err);
  }

  res.json({ data: await fetchRoom(id) });
});

// DELETE /api/admin/rooms/:id
r.delete('/rooms/:id', async (req, res) => {
  const id = parseId(req.params.id);

  const storedPaths = await withTx(async (client) => {
    const { rows: photos } = await client.query('SELECT storage_path FROM room_photos WHERE room_id = $1', [id]);
    const { rowCount } = await client.query('DELETE FROM rooms WHERE id = $1', [id]);
    if (!rowCount) throw new HttpError(404, 'Kamar tidak ditemukan');
    return photos.map((p) => p.storage_path);
  });

  await removeStored(storedPaths);
  res.json({ ok: true });
});

// PATCH /api/admin/rooms/:id/active  (Soft nonaktif/aktifkan kembali kamar tanpa menghapus riwayat)
r.patch('/rooms/:id/active', async (req, res) => {
  const id = parseId(req.params.id);
  const { is_active: nextActive } = z.object({ is_active: z.boolean() }).parse(req.body);

  await withTx(async (client) => {
    const { rows } = await client.query(
      'SELECT code, is_active, status FROM rooms WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');
    const prev = rows[0];
    if (Boolean(prev.is_active) === nextActive) return;

    if (nextActive) {
      await client.query(
        `UPDATE rooms
         SET is_active = true, status = 'unconfirmed', available_from = NULL, updated_at = now()
         WHERE id = $1`,
        [id],
      );
    } else {
      await client.query(
        'UPDATE rooms SET is_active = false, updated_at = now() WHERE id = $1',
        [id],
      );
    }

    await recordStatusEvent(client, {
      roomId: id,
      roomCode: prev.code,
      kind: 'active',
      fromValue: prev.is_active ? 'active' : 'inactive',
      toValue: nextActive ? 'active' : 'inactive',
    });
  });

  res.json({ data: await fetchRoom(id) });
});

// PATCH /api/admin/rooms/:id/status  (FR-14, ubah status cepat + opsional available_from)
r.patch('/rooms/:id/status', async (req, res) => {
  const id = parseId(req.params.id);
  const body = z
    .object({
      status: statusEnum,
      available_from: z.string().trim().max(20).nullable().optional(),
    })
    .parse(req.body);

  const availCheck = validateAvailableFrom(body.available_from ?? null, body.status);
  if (!availCheck.ok) throw new HttpError(422, availCheck.message);

  const nextAvailableFrom = body.status === 'occupied' ? availCheck.value : null;

  await withTx(async (client) => {
    const { rows: existingRows } = await client.query(
      'SELECT code, status FROM rooms WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!existingRows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

    const prev = existingRows[0];
    await client.query(
      'UPDATE rooms SET status = $1, available_from = $2, updated_at = now() WHERE id = $3',
      [body.status, nextAvailableFrom, id],
    );

    if (body.status !== prev.status) {
      await recordStatusEvent(client, {
        roomId: id,
        roomCode: prev.code,
        kind: 'status',
        fromValue: prev.status,
        toValue: body.status,
      });
    }
  });

  res.json({ data: await fetchRoom(id) });
});

// POST /api/admin/rooms/:id/photos  (multipart, field "photos", maks 10 file, 5 MB/file)
r.post('/rooms/:id/photos', upload.array('photos', 10), async (req, res) => {
  const id = parseId(req.params.id);
  const files = req.files ?? [];

  if (!files.length) throw new HttpError(400, 'Tidak ada foto yang diunggah');

  for (const f of files) {
    if (!checkImageSignature(f.buffer, f.mimetype)) {
      throw new HttpError(422, 'Isi file bukan gambar yang valid');
    }
  }

  const storedPaths = await storeUploadedFiles(files);

  try {
    const inserted = await withTx(async (client) => {
      const { rowCount } = await client.query('SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE', [id]);
      if (!rowCount) throw new HttpError(404, 'Kamar tidak ditemukan');

      const { rows: [{ n }] } = await client.query(
        'SELECT COUNT(*)::int AS n FROM room_photos WHERE room_id = $1',
        [id],
      );
      const { rows: [{ m }] } = await client.query(
        'SELECT COALESCE(MAX(sort_order), -1)::int AS m FROM room_photos WHERE room_id = $1',
        [id],
      );

      const out = [];
      for (const [i, storagePath] of storedPaths.entries()) {
        const { rows } = await client.query(
          `INSERT INTO room_photos (room_id, storage_path, sort_order, is_cover)
           VALUES ($1, $2, $3, $4)
           RETURNING id, storage_path, sort_order, is_cover`,
          [id, storagePath, m + 1 + i, n === 0 && i === 0],
        );
        out.push(rows[0]);
      }

      await client.query('UPDATE rooms SET updated_at = now() WHERE id = $1', [id]);
      return out;
    });

    res.status(201).json({
      data: inserted.map((p) => ({
        id: p.id,
        url: fileUrl(p.storage_path),
        is_cover: p.is_cover,
        sort_order: p.sort_order,
      })),
    });
  } catch (err) {
    // Bersihkan file yang sudah tersimpan jika transaksi database gagal
    await removeStored(storedPaths);
    throw err;
  }
});

// PATCH /api/admin/rooms/:id/photos/:photoId  (atur sampul dan urutan)
r.patch('/rooms/:id/photos/:photoId', async (req, res) => {
  const id = parseId(req.params.id);
  const photoId = parseId(req.params.photoId);
  const body = z
    .object({
      is_cover: z.literal(true).optional(),
      sort_order: z.number().int().min(0).max(999).optional(),
    })
    .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada data yang diubah' })
    .parse(req.body);

  await withTx(async (client) => {
    const { rowCount } = await client.query(
      'SELECT 1 FROM room_photos WHERE id = $1 AND room_id = $2 FOR UPDATE',
      [photoId, id],
    );
    if (!rowCount) throw new HttpError(404, 'Foto tidak ditemukan');

    if (body.is_cover) {
      await client.query('UPDATE room_photos SET is_cover = false WHERE room_id = $1', [id]);
      await client.query('UPDATE room_photos SET is_cover = true WHERE id = $1', [photoId]);
    }
    if (body.sort_order !== undefined) {
      await client.query('UPDATE room_photos SET sort_order = $1 WHERE id = $2', [body.sort_order, photoId]);
    }
    await client.query('UPDATE rooms SET updated_at = now() WHERE id = $1', [id]);
  });

  res.json({ data: await fetchRoom(id) });
});

// DELETE /api/admin/rooms/:id/photos/:photoId
r.delete('/rooms/:id/photos/:photoId', async (req, res) => {
  const id = parseId(req.params.id);
  const photoId = parseId(req.params.photoId);

  const storedPath = await withTx(async (client) => {
    const { rows } = await client.query(
      'DELETE FROM room_photos WHERE id = $1 AND room_id = $2 RETURNING storage_path, is_cover',
      [photoId, id],
    );
    if (!rows.length) throw new HttpError(404, 'Foto tidak ditemukan');

    // Jika sampul dihapus, pindahkan sampul ke foto pertama yang tersisa
    if (rows[0].is_cover) {
      await client.query(
        `UPDATE room_photos SET is_cover = true
         WHERE id = (SELECT id FROM room_photos WHERE room_id = $1 ORDER BY sort_order, id LIMIT 1)`,
        [id],
      );
    }
    await client.query('UPDATE rooms SET updated_at = now() WHERE id = $1', [id]);
    return rows[0].storage_path;
  });

  await removeStored([storedPath]);
  res.json({ data: await fetchRoom(id) });
});

// GET /api/admin/property
r.get('/property', async (_req, res) => {
  res.json({ data: await getProperty() });
});

const propertyBody = z.object({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().min(1).max(300),
  maps_url: z.string().url().max(500).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  whatsapp_number: z
    .string()
    .regex(/^62\d{8,13}$/, 'Gunakan format internasional tanpa tanda +, contoh 6281234567890')
    .nullable()
    .optional(),
  wa_message_template: z.string().max(500).nullable().optional(),
  gender: z.enum(['putra', 'putri', 'campur']).nullable().optional(),
  electricity_included: z.enum(['termasuk', 'tidak', 'tidak_diketahui']).nullable().optional(),
  shared_facilities: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  official_data_from: z.string().trim().max(20).nullable().optional(),
});

// PUT /api/admin/property
r.put('/property', async (req, res) => {
  const b = propertyBody.parse(req.body);

  let officialDataFrom = null;
  const hasOfficialDate = b.official_data_from !== undefined;
  if (hasOfficialDate && b.official_data_from !== null && b.official_data_from !== '') {
    const parsed = parseIsoDate(b.official_data_from);
    if (!parsed) {
      throw new HttpError(422, 'Tanggal mulai data resmi harus berupa tanggal yang sah (YYYY-MM-DD).');
    }
    if (parsed.iso > wibToday()) {
      throw new HttpError(422, 'Tanggal mulai data resmi tidak boleh melewati hari ini (WIB).');
    }
    officialDataFrom = parsed.iso;
  }

  await query(
    `INSERT INTO property_settings
       (id, name, address, maps_url, latitude, longitude, whatsapp_number, wa_message_template,
        gender, electricity_included, shared_facilities, official_data_from, updated_at)
     VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $12, now())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       address = EXCLUDED.address,
       maps_url = EXCLUDED.maps_url,
       latitude = EXCLUDED.latitude,
       longitude = EXCLUDED.longitude,
       whatsapp_number = EXCLUDED.whatsapp_number,
       wa_message_template = EXCLUDED.wa_message_template,
       gender = COALESCE(EXCLUDED.gender, property_settings.gender),
       electricity_included = COALESCE(EXCLUDED.electricity_included, property_settings.electricity_included),
       shared_facilities = CASE
         WHEN $11::boolean THEN EXCLUDED.shared_facilities
         ELSE property_settings.shared_facilities
       END,
       official_data_from = CASE
         WHEN $13::boolean THEN EXCLUDED.official_data_from
         ELSE property_settings.official_data_from
       END,
       updated_at = now()`,
    [
      b.name,
      b.address,
      b.maps_url ?? null,
      b.latitude ?? null,
      b.longitude ?? null,
      b.whatsapp_number ?? null,
      b.wa_message_template ?? null,
      b.gender ?? null,
      b.electricity_included ?? null,
      b.shared_facilities ?? [],
      b.shared_facilities !== undefined,
      officialDataFrom,
      hasOfficialDate,
    ],
  );

  res.json({ data: await getProperty() });
});

// --- Manajemen FAQ Biaya & Aturan (/api/admin/faqs) ---

// GET /api/admin/faqs  (semua entri termasuk draft dan nonaktif)
r.get('/faqs', async (_req, res) => {
  const { rows } = await query(
    `SELECT id, topic, question, answer, status, active, source_note, updated_at
     FROM faq_entries
     ORDER BY id ASC`,
  );
  res.json({ data: sortFaqEntries(rows) });
});

// POST /api/admin/faqs  (entri baru selalu default draft & active)
r.post('/faqs', async (req, res) => {
  const b = createFaqSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO faq_entries (topic, question, answer, status, active, source_note, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     RETURNING id, topic, question, answer, status, active, source_note, updated_at`,
    [
      b.topic,
      b.question,
      b.answer,
      b.status ?? 'draft',
      b.active ?? true,
      b.source_note ?? null,
    ],
  );
  res.status(201).json({ data: rows[0] });
});

// PUT /api/admin/faqs/:id
r.put('/faqs/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const b = updateFaqSchema.parse(req.body);

  const allowedCols = ['topic', 'question', 'answer', 'status', 'active', 'source_note'];
  const sets = [];
  const params = [];
  for (const col of allowedCols) {
    if (b[col] !== undefined) {
      params.push(b[col]);
      sets.push(`${col} = $${params.length}`);
    }
  }
  params.push(id);

  const { rows } = await query(
    `UPDATE faq_entries SET ${sets.join(', ')}, updated_at = now()
     WHERE id = $${params.length}
     RETURNING id, topic, question, answer, status, active, source_note, updated_at`,
    params,
  );
  if (!rows.length) throw new HttpError(404, 'Entri FAQ tidak ditemukan');
  res.json({ data: rows[0] });
});

// PATCH /api/admin/faqs/:id/status  (verifikasi / nonaktifkan tanpa menghapus baris)
r.patch('/faqs/:id/status', async (req, res) => {
  const id = parseId(req.params.id);
  const b = faqStatusPatchSchema.parse(req.body);

  const sets = [];
  const params = [];
  if (b.status !== undefined) {
    params.push(b.status);
    sets.push(`status = $${params.length}`);
  }
  if (b.active !== undefined) {
    params.push(b.active);
    sets.push(`active = $${params.length}`);
  }
  params.push(id);

  const { rows } = await query(
    `UPDATE faq_entries SET ${sets.join(', ')}, updated_at = now()
     WHERE id = $${params.length}
     RETURNING id, topic, question, answer, status, active, source_note, updated_at`,
    params,
  );
  if (!rows.length) throw new HttpError(404, 'Entri FAQ tidak ditemukan');
  res.json({ data: rows[0] });
});

// GET /api/admin/maintenance?status=&lokasi=  (Catatan perawatan kamar & area bersama, maks 500)
r.get('/maintenance', async (req, res) => {
  const statusFilter = typeof req.query?.status === 'string' ? req.query.status.trim() : '';
  const lokasiFilter = typeof req.query?.lokasi === 'string' ? req.query.lokasi.trim() : '';

  const where = [];
  const params = [];

  if (statusFilter === 'belum-selesai') {
    where.push("status IN ('reported', 'in_progress')");
  } else if (['reported', 'in_progress', 'done'].includes(statusFilter)) {
    params.push(statusFilter);
    where.push(`status = $${params.length}`);
  }

  if (lokasiFilter) {
    params.push(lokasiFilter);
    where.push(`location = $${params.length}`);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await query(
    `SELECT id, location, category, note,
            to_char(reported_day, 'YYYY-MM-DD') AS reported_day,
            status,
            to_char(done_day, 'YYYY-MM-DD') AS done_day,
            created_at, updated_at
     FROM maintenance_logs
     ${whereSql}
     ORDER BY reported_day DESC, created_at DESC, id DESC
     LIMIT 500`,
    params,
  );

  res.set('Cache-Control', 'no-store');
  res.json({ data: rows });
});

// POST /api/admin/maintenance  (Tambah laporan perawatan — nol PII, tanpa delete)
r.post('/maintenance', async (req, res) => {
  const { rows: roomRows } = await query('SELECT code FROM rooms WHERE is_active = true');
  const validRoomCodes = new Set(roomRows.map((row) => row.code));
  const check = validateCreateMaintenance(req.body || {}, { validRoomCodes, todayWib: wibToday() });
  if (!check.ok) {
    throw new HttpError(422, check.message);
  }

  const { location, category, note, reported_day } = check.value;
  const { rows } = await query(
    `INSERT INTO maintenance_logs (location, category, note, reported_day, status, done_day)
     VALUES ($1, $2, $3, $4::date, 'reported', NULL)
     RETURNING id, location, category, note,
               to_char(reported_day, 'YYYY-MM-DD') AS reported_day,
               status,
               to_char(done_day, 'YYYY-MM-DD') AS done_day,
               created_at, updated_at`,
    [location, category, note, reported_day],
  );

  res.status(201).json({ data: rows[0] });
});

// PATCH /api/admin/maintenance/:id/status  (Ubah status laporan perawatan)
r.patch('/maintenance/:id/status', async (req, res) => {
  const id = parseId(req.params.id);
  const { rows: existingRows } = await query(
    `SELECT id, to_char(reported_day, 'YYYY-MM-DD') AS reported_day, status
     FROM maintenance_logs
     WHERE id = $1`,
    [id],
  );
  if (!existingRows.length) {
    throw new HttpError(404, 'Catatan perawatan tidak ditemukan');
  }

  const check = validatePatchMaintenanceStatus(req.body || {}, existingRows[0], {
    todayWib: wibToday(),
  });
  if (!check.ok) {
    throw new HttpError(422, check.message);
  }

  const { status, done_day } = check.value;
  const { rows } = await query(
    `UPDATE maintenance_logs
     SET status = $1, done_day = $2::date, updated_at = now()
     WHERE id = $3
     RETURNING id, location, category, note,
               to_char(reported_day, 'YYYY-MM-DD') AS reported_day,
               status,
               to_char(done_day, 'YYYY-MM-DD') AS done_day,
               created_at, updated_at`,
    [status, done_day, id],
  );

  res.json({ data: rows[0] });
});

export default r;
