import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../errors.js';
import { ROOM_SELECT, mapRoom } from '../rooms.js';
import { optionalAdmin } from '../middleware/auth.js';
import { getProperty, toPublicProperty, buildWaUrl } from '../property.js';
import { resolveRequestWebBaseUrl } from '../lib/publicWebUrl.js';
import {
  callAiChat,
  getAiPriceOptions,
  predictAiPrice,
  resolveDefaultRegionFromProperty,
} from '../lib/aiClient.js';
import { analyzeDynamicQuery, buildDynamicAnswer, detectFallbackGuardrail } from '../lib/chatDynamic.js';
import {
  cleanProductionReply,
  hasKbSource,
  isAiUnableOrTroubleReply,
  resolveAiRouteMeta,
} from '../lib/chatHelpers.js';
import { wibToday, wibWindow30Days } from '../lib/wibDate.js';
import {
  FILTER_USAGE_KEYS,
  TRACKED_PAGES,
  TRAFFIC_SOURCES,
  buildVisitMetricKeys,
  normalizeTrafficSource,
} from '../lib/trafficSource.js';
import {
  MOST_ASKED_COUNT_LABEL,
  MOST_ASKED_EMPTY_MESSAGE,
  MOST_ASKED_METRIC,
  MOST_ASKED_SOURCE_LABEL,
  MOST_ASKED_TIE_RULE,
  rankMostAskedRows,
} from '../lib/mostAsked.js';
import { sortFaqEntries, toPublicFaq } from '../lib/faq.js';
import {
  CHAT_ANSWER_RETENTION_DAYS,
  buildChatAnswerRecord,
} from '../lib/chatAnswers.js';
import { filterRoomOnlyFacilities } from '../lib/sharedFacilities.js';

const r = Router();

// Kamar yang boleh tampil ke publik: aktif dan sudah diverifikasi pengelola
const PUBLIC_WHERE = "r.is_active = true AND r.verification_status = 'verified'";

const FAQ_FALLBACK =
  'Maaf, asisten sedang tidak tersedia. Silakan hubungi pengelola lewat WhatsApp untuk informasi kamar.';

const limiter = (limit) =>
  rateLimit({ windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false });

const listQuery = z.object({
  status: z.enum(['available', 'occupied', 'unconfirmed']).optional(),
  ac: z.enum(['true', 'false']).optional(),
  min_price: z.coerce.number().int().nonnegative().optional(),
  max_price: z.coerce.number().int().nonnegative().optional(),
});

// GET /api/rooms?status=&ac=&min_price=&max_price=
r.get('/rooms', async (req, res) => {
  const q = listQuery.parse(req.query);
  const where = [PUBLIC_WHERE];
  const params = [];

  if (q.status) {
    params.push(q.status);
    where.push(`r.status = $${params.length}`);
  }
  if (q.ac) {
    params.push(q.ac === 'true');
    where.push(`r.has_ac = $${params.length}`);
  }
  if (q.min_price !== undefined) {
    params.push(q.min_price);
    where.push(`r.price_monthly >= $${params.length}`);
  }
  if (q.max_price !== undefined) {
    params.push(q.max_price);
    where.push(`r.price_monthly <= $${params.length}`);
  }

  const { rows } = await query(`${ROOM_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.code`, params);
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.json({ data: rows.map((row) => mapRoom(row)) });
});

// GET /api/rooms/popular  ("Paling banyak ditanyakan": klik tombol WhatsApp 30 hari WIB, non-demo)
r.get('/rooms/popular', async (_req, res) => {
  const win = wibWindow30Days();
  const { rows: clickRows } = await query(
    `SELECT r.id, r.code, COUNT(e.id)::int AS clicks
     FROM room_events e
     JOIN rooms r ON r.id = e.room_id
     WHERE e.event_type = 'wa_click'
       AND e.is_demo = false
       AND e.created_at >= $1
       AND e.created_at < $2
       AND ${PUBLIC_WHERE}
     GROUP BY r.id, r.code
     ORDER BY clicks DESC, r.code ASC`,
    [win.startUtcIso, win.endUtcExclusiveIso],
  );

  const ranked = rankMostAskedRows(clickRows, 3);
  const meta = {
    metric: MOST_ASKED_METRIC,
    source_label: MOST_ASKED_SOURCE_LABEL,
    count_label: MOST_ASKED_COUNT_LABEL,
    empty_message: MOST_ASKED_EMPTY_MESSAGE,
    period: win.label,
    period_start: win.start,
    period_end: win.end,
    period_days: win.days,
    source: MOST_ASKED_SOURCE_LABEL,
    tie_rule: MOST_ASKED_TIE_RULE,
  };

  res.set('Cache-Control', 'no-store');

  if (!ranked.length) {
    return res.json({
      data: [],
      state: 'empty',
      meta,
      message: MOST_ASKED_EMPTY_MESSAGE,
    });
  }

  const ids = ranked.map((x) => x.id);
  const { rows } = await query(`${ROOM_SELECT} WHERE r.id = ANY($1::int[]) AND ${PUBLIC_WHERE}`, [ids]);
  const byId = new Map(rows.map((row) => [row.id, row]));

  const data = [];
  for (const item of ranked) {
    const row = byId.get(item.id);
    if (!row) continue;

    const room = mapRoom(row);
    room.popularity = {
      rank: item.rank,
      clicks: item.clicks,
      metric: MOST_ASKED_METRIC,
      period: win.label,
      value: item.clicks,
      source: MOST_ASKED_SOURCE_LABEL,
    };
    data.push(room);
  }

  res.json({
    data,
    state: data.length ? 'ready' : 'empty',
    meta,
    message: data.length ? null : MOST_ASKED_EMPTY_MESSAGE,
  });
});

// GET /api/faqs  (entri FAQ publik: hanya verified & active, urutan topik baku)
r.get('/faqs', async (_req, res) => {
  const { rows } = await query(
    `SELECT id, topic, question, answer, updated_at
     FROM faq_entries
     WHERE status = 'verified' AND active = true
     ORDER BY id ASC`,
  );
  const sorted = sortFaqEntries(rows).map(toPublicFaq);
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.json({ data: sorted });
});

// GET /api/rooms/:code  (detail + tautan WhatsApp)
r.get('/rooms/:code', async (req, res) => {
  const { rows } = await query(`${ROOM_SELECT} WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
    req.params.code,
  ]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

  const property = await getProperty();
  const room = mapRoom(rows[0]);
  const webBaseUrl = resolveRequestWebBaseUrl(req, config.publicWebUrl);
  room.whatsapp_url = buildWaUrl(property, room, { webBaseUrl });

  res.json({ data: room });
});

// GET /api/property
r.get('/property', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json({ data: toPublicProperty(await getProperty()) });
});

const eventBody = z.object({
  room_code: z.string().min(1).max(20),
  event_type: z.enum(['room_view', 'wa_click']),
  source: z.enum(TRAFFIC_SOURCES).optional(),
});

// POST /api/events  (FR-10, fitur tambahan + sumber promosi opsional)
r.post('/events', limiter(60), optionalAdmin, async (req, res) => {
  const body = eventBody.parse(req.body);

  const { rows } = await query(`SELECT r.id FROM rooms r WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
    body.room_code,
  ]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

  // Aktivitas admin ditandai sebagai demo agar tidak masuk statistik
  await query('INSERT INTO room_events (room_id, event_type, is_demo, source) VALUES ($1, $2, $3, $4)', [
    rows[0].id,
    body.event_type,
    Boolean(req.admin),
    normalizeTrafficSource(body.source),
  ]);

  res.status(201).json({ ok: true });
});

const visitBody = z.object({
  source: z.enum(TRAFFIC_SOURCES).optional(),
  page: z.enum(TRACKED_PAGES).nullable().optional(),
  filters: z.array(z.enum(FILTER_USAGE_KEYS)).max(4).optional().default([]),
});

// POST /api/visits  (Counter agregat harian WIB per sumber/halaman/saringan; nol data pribadi)
r.post('/visits', limiter(120), optionalAdmin, async (req, res) => {
  const body = visitBody.parse(req.body);
  // Aktivitas admin tidak dicatat agar statistik publik tetap bersih
  if (req.admin) return res.status(201).json({ ok: true });

  const metrics = buildVisitMetricKeys({
    source: body.source,
    page: body.page ?? null,
    filters: body.filters,
  });

  if (metrics.length > 0) {
    const dayWib = wibToday();
    await query(
      `INSERT INTO catalog_daily_metrics (day_wib, metric, count)
       SELECT $1::date, UNNEST($2::text[]), 1
       ON CONFLICT (day_wib, metric) DO UPDATE SET count = catalog_daily_metrics.count + 1`,
      [dayWib, metrics],
    );
  }

  res.status(201).json({ ok: true });
});

async function recordChatMetadata({ intent, sourceType, isFallback, matchedRoomsCount }) {
  try {
    await query(
      `INSERT INTO chat_events (day_wib, intent, source_type, is_fallback, matched_rooms_count)
       VALUES ($1::date, $2, $3, $4, $5)`,
      [wibToday(), intent ?? null, sourceType, Boolean(isFallback), Number(matchedRoomsCount || 0)],
    );
  } catch (err) {
    console.warn('[chat] gagal mencatat metadata anonim:', err.message);
  }
}

async function recordChatAnswerSafe({ answer, intent, sourceType, isFallback, confidence, address }) {
  try {
    const record = buildChatAnswerRecord({
      answer,
      intent,
      sourceType,
      isFallback,
      confidence,
      address,
    });
    if (!record) return;

    await query(
      `INSERT INTO chat_answers (answer_text, intent, source_type, is_fallback, confidence, day_wib)
       VALUES ($1, $2, $3, $4, $5, $6::date)`,
      [
        record.answer_text,
        record.intent,
        record.source_type,
        record.is_fallback,
        record.confidence,
        record.day_wib,
      ],
    );

    await query(
      `DELETE FROM chat_answers WHERE created_at < now() - ($1::int * INTERVAL '1 day')`,
      [CHAT_ANSWER_RETENTION_DAYS],
    );
  } catch {
    // R4.6: jangan pernah menggagalkan chat dan jangan pernah mencetak teks jawaban/pertanyaan di log.
    console.warn('[chat] gagal mencatat riwayat jawaban.');
  }
}

const predictPriceBody = z.object({
  province: z.string().max(80).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  subdistrict: z.string().trim().min(2).max(80),
  nearest_campus: z.string().max(40).nullable().optional(),
  dist_nearest_campus_km: z.coerce.number().min(0).max(30).nullable().optional(),
  gender_label: z.string().max(20).optional().default('putra'),
  kost_type_bucket: z.string().max(40).optional().default('standar'),
  electricity_included: z.enum(['termasuk', 'tidak', 'tidak_diketahui']).nullable().optional(),
  size_m2: z.coerce.number().min(4).max(100).nullable().optional(),
  length_m: z.coerce.number().min(1).max(20).nullable().optional(),
  width_m: z.coerce.number().min(1).max(20).nullable().optional(),
  building_year: z.coerce.number().int().min(1900).max(2030).nullable().optional(),
  facilities: z.array(z.string()).max(40).optional().default([]),
  shared_facilities: z.array(z.string()).max(40).optional().default([]),
  near_facilities: z.array(z.string()).max(12).optional().default([]),
  facility_flags: z.record(z.string(), z.boolean()).optional().default({}),
  has_ac: z.boolean().nullable().optional(),
  has_private_bathroom: z.boolean().nullable().optional(),
  has_wifi: z.boolean().nullable().optional(),
  has_hot_water: z.boolean().nullable().optional(),
  has_car_parking: z.boolean().nullable().optional(),
  is_furnished: z.boolean().nullable().optional(),
});

// GET /api/price-options  -> Opsi wilayah, kampus, & 77 fitur AI + default wilayah dari DB
r.get('/price-options', limiter(60), async (_req, res) => {
  const [options, property] = await Promise.all([getAiPriceOptions(), getProperty()]);
  options.default_region = resolveDefaultRegionFromProperty(options.default_region, property);
  res.json({ data: options });
});

// POST /api/predict-price  -> Validasi input sesuai kontrak AI dan teruskan ke model AI
r.post('/predict-price', limiter(30), async (req, res) => {
  const payload = predictPriceBody.parse(req.body);
  const prediction = await predictAiPrice(payload);
  res.json({ data: prediction });
});

// GET /api/internal/rooms  -> Format kompatibel untuk ROOMS_SOURCE=api pada layanan AI
r.get('/internal/rooms', async (req, res) => {
  if (config.aiInternalKey && req.headers['x-internal-key'] !== config.aiInternalKey) {
    throw new HttpError(401, 'X-Internal-Key tidak valid.');
  }
  const [{ rows }, property] = await Promise.all([
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 100`),
    getProperty(),
  ]);
  const statusMap = {
    available: 'tersedia',
    occupied: 'terisi',
    unconfirmed: 'belum_terkonfirmasi',
  };
  const rooms = rows.map((row) => ({
    room_code: row.code,
    room_type: row.room_type,
    house: row.house,
    floor: 1,
    gender: 'putra',
    size_m2: row.size_m2,
    status: statusMap[row.status] || 'belum_terkonfirmasi',
    has_ac: Boolean(row.has_ac),
    price_monthly: row.price_monthly,
    facilities: filterRoomOnlyFacilities(row.facilities || []).map((f) => f.name),
    updated_at: row.updated_at,
    is_dummy: false,
  }));
  res.json({
    data: {
      is_dummy: false,
      property: toPublicProperty(property),
      rooms,
    },
  });
});

const chatBody = z.object({
  message: z.string().trim().min(1).max(1000),
  session_id: z.string().max(120).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(8000).transform((v) => v.slice(0, 2000)),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  context: z
    .object({
      room_code: z.string().max(20).nullable().optional(),
    })
    .nullable()
    .optional(),
});

// POST /api/chat  -> Gabungan Dynamic DB PostgreSQL + Static Knowledge Base RAG AI
r.post('/chat', limiter(20), async (req, res) => {
  const { message, session_id, history, context } = chatBody.parse(req.body);

  const [property, { rows }] = await Promise.all([
    getProperty(),
    query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 100`),
  ]);

  const rooms = rows.map((row) => mapRoom(row));
  const waUrl = buildWaUrl(property);
  const analysis = analyzeDynamicQuery(message, rooms, property, { context, history });
  const dynamicResult = buildDynamicAnswer(analysis, rooms, property, waUrl);
  const guardrailFallback = detectFallbackGuardrail(message, rooms, property, waUrl);

  let aiResult = null;
  if (config.fastapiUrl) {
    try {
      aiResult = await callAiChat({ message, history, session_id, context, mode: 'rag' });
    } catch (err) {
      console.error('[chat] ai upstream error:', err.message);
    }
  }

  // 1. Jika AI memblokir pertanyaan di luar konteks atau rute keluhan terkonfirmasi, prioritaskan guardrail
  const isAiOoc =
    aiResult && aiResult.intent === 'di_luar_konteks' && Number(aiResult.confidence || 0) >= 0.9;
  const isConfirmedComplaint =
    aiResult &&
    aiResult.intent === 'keluhan' &&
    (guardrailFallback.intent === 'keluhan' || !dynamicResult.handled);

  const sendChatReply = (data) => {
    recordChatMetadata({
      intent: data.intent,
      sourceType: data.source_type,
      isFallback: data.fallback,
      matchedRoomsCount: Array.isArray(data.matched_rooms) ? data.matched_rooms.length : 0,
    });
    recordChatAnswerSafe({
      answer: data.answer,
      intent: data.intent,
      sourceType: data.source_type,
      isFallback: data.fallback,
      confidence: data.confidence,
      address: property?.address ?? null,
    });
    return res.json({ data });
  };

  if (isAiOoc || isConfirmedComplaint) {
    return sendChatReply({
      answer: cleanProductionReply(aiResult.reply),
      intent: aiResult.intent,
      confidence: aiResult.confidence,
      fallback: false,
      source_type: 'static_kb',
      sources: [],
      matched_rooms: [],
      whatsapp_url: null,
    });
  }

  // Guardrail lokal saat layanan AI mati/tidak aktif agar keluhan atau OOC tidak salah dijawab katalog kamar
  if (guardrailFallback.handled) {
    return sendChatReply({
      answer: cleanProductionReply(guardrailFallback.answer),
      intent: guardrailFallback.intent,
      confidence: 0.9,
      fallback: false,
      source_type: 'static_kb',
      sources: [],
      matched_rooms: [],
      whatsapp_url: null,
    });
  }

  // 2. Jika query memerlukan data aktual database (wilayah, budget, fasilitas, perbandingan, rekomendasi)
  if (dynamicResult.handled) {
    const aiHasStaticContext =
      aiResult &&
      !aiResult.fallback &&
      !isAiUnableOrTroubleReply(aiResult.reply) &&
      aiResult.intent !== 'tanya_ketersediaan' &&
      hasKbSource(aiResult.sources);

    if (aiHasStaticContext && (analysis.isRegionSearch || analysis.isRecommend)) {
      const cleanAiReply = cleanProductionReply(aiResult.reply);
      const hybridAnswer = cleanAiReply
        ? `${dynamicResult.answer}\n\n**Informasi Tambahan:**\n${cleanAiReply}`
        : dynamicResult.answer;
      return sendChatReply({
        answer: cleanProductionReply(hybridAnswer),
        intent: aiResult.intent || 'tanya_ketersediaan',
        confidence: Math.max(0.85, Number(aiResult.confidence || 0)),
        fallback: false,
        source_type: 'hybrid',
        sources: [],
        matched_rooms: dynamicResult.matchedRooms,
        whatsapp_url: null,
      });
    }

    const isDynamicFallback = Boolean(dynamicResult.isFallbackTrouble);
    const dynamicIntent = analysis.isSharedFacilityOnly
      ? 'tanya_fasilitas'
      : analysis.isCompare
        ? 'banding_kamar'
        : analysis.isRecommend
          ? 'rekomendasi_kamar'
          : 'tanya_ketersediaan';
    return sendChatReply({
      answer: cleanProductionReply(dynamicResult.answer),
      intent: dynamicIntent,
      confidence: 0.95,
      fallback: isDynamicFallback,
      source_type: isDynamicFallback ? 'fallback' : 'dynamic_db',
      sources: [],
      matched_rooms: dynamicResult.matchedRooms,
      whatsapp_url: isDynamicFallback ? waUrl : null,
    });
  }

  // 3. Pertanyaan pengetahuan statis / aturan / FAQ dari layanan AI
  if (aiResult && aiResult.reply) {
    const routeMeta = resolveAiRouteMeta(aiResult);
    return sendChatReply({
      answer: cleanProductionReply(aiResult.reply),
      intent: aiResult.intent || 'rag',
      confidence: aiResult.confidence ?? 0.8,
      fallback: routeMeta.fallback,
      source_type: routeMeta.sourceType,
      sources: [],
      matched_rooms: [],
      whatsapp_url: routeMeta.shouldShowWhatsapp ? waUrl : null,
    });
  }

  // 4. Fallback terakhir jika layanan AI tidak aktif & bukan query dinamis
  return sendChatReply({
    answer: FAQ_FALLBACK,
    intent: 'fallback',
    confidence: 0,
    fallback: true,
    source_type: 'fallback',
    sources: [],
    matched_rooms: [],
    whatsapp_url: waUrl,
  });
});

export default r;
