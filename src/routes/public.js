import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../errors.js';
import { ROOM_SELECT, mapRoom } from '../rooms.js';
import { optionalAdmin } from '../middleware/auth.js';
import { getProperty, toPublicProperty, buildWaUrl } from '../property.js';

const r = Router();

// Kamar yang boleh tampil ke publik: aktif dan sudah diverifikasi pengelola
const PUBLIC_WHERE = "r.is_active = true AND r.verification_status = 'verified'";

// KONFIRMASI PIC: definisi "kamar paling diminati" belum disepakati
const BEST_SELLER_METRIC = 'best_seller';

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
  res.json({ data: rows.map((row) => mapRoom(row)) });
});

// GET /api/rooms/popular  (FR-07: hanya dari data acuan yang disetujui)
r.get('/rooms/popular', async (_req, res) => {
  const { rows: refs } = await query(
    `SELECT r.id
     FROM popularity_reference p
     JOIN rooms r ON r.id = p.room_id
     WHERE p.metric = $1 AND ${PUBLIC_WHERE}
     ORDER BY p.value DESC, r.code
     LIMIT 5`,
    [BEST_SELLER_METRIC],
  );

  if (!refs.length) {
    return res.json({
      data: [],
      message: 'Data acuan belum tersedia; kamar paling diminati belum bisa divalidasi.',
    });
  }

  const ids = refs.map((x) => x.id);
  const { rows } = await query(`${ROOM_SELECT} WHERE r.id = ANY($1::int[]) AND ${PUBLIC_WHERE}`, [ids]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const data = ids.filter((id) => byId.has(id)).map((id) => mapRoom(byId.get(id)));

  res.json({ data, message: null });
});

// GET /api/rooms/:code  (detail + tautan WhatsApp)
r.get('/rooms/:code', async (req, res) => {
  const { rows } = await query(`${ROOM_SELECT} WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
    req.params.code,
  ]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

  const property = await getProperty();
  const room = mapRoom(rows[0]);
  room.whatsapp_url = buildWaUrl(property, room);

  res.json({ data: room });
});

// GET /api/property
r.get('/property', async (_req, res) => {
  res.json({ data: toPublicProperty(await getProperty()) });
});

const eventBody = z.object({
  room_code: z.string().min(1).max(20),
  event_type: z.enum(['room_view', 'wa_click']),
});

// POST /api/events  (FR-10, fitur tambahan)
r.post('/events', limiter(60), optionalAdmin, async (req, res) => {
  const body = eventBody.parse(req.body);

  const { rows } = await query(`SELECT r.id FROM rooms r WHERE LOWER(r.code) = LOWER($1) AND ${PUBLIC_WHERE}`, [
    body.room_code,
  ]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');

  // Aktivitas admin ditandai sebagai demo agar tidak masuk statistik
  await query('INSERT INTO room_events (room_id, event_type, is_demo) VALUES ($1, $2, $3)', [
    rows[0].id,
    body.event_type,
    Boolean(req.admin),
  ]);

  res.status(201).json({ ok: true });
});

const chatBody = z.object({
  message: z.string().trim().min(1).max(500),
});

// POST /api/chat  -> FastAPI -> Gemini. Jika gagal, kembalikan FAQ statis + WhatsApp.
r.post('/chat', limiter(20), async (req, res) => {
  const { message } = chatBody.parse(req.body);

  const property = await getProperty();
  const waUrl = buildWaUrl(property);
  const fallback = () =>
    res.json({ data: { answer: FAQ_FALLBACK, fallback: true, whatsapp_url: waUrl } });

  if (!config.fastapiUrl) return fallback();

  // Konteks dibatasi hanya ke fakta kamar yang sudah terverifikasi
  const { rows } = await query(`${ROOM_SELECT} WHERE ${PUBLIC_WHERE} ORDER BY r.code LIMIT 100`);
  const facts = rows.map((x) => ({
    code: x.code,
    room_type: x.room_type,
    house: x.house,
    price_monthly: x.price_monthly,
    has_ac: x.has_ac,
    status: x.status,
    facilities: x.facilities.map((f) => f.name),
    updated_at: x.updated_at,
  }));

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.chatTimeoutMs);

    let upstream;
    try {
      upstream = await fetch(`${config.fastapiUrl}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, rooms: facts, property: toPublicProperty(property) }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!upstream.ok) throw new Error(`FastAPI merespons ${upstream.status}`);

    const data = await upstream.json();
    if (typeof data.answer !== 'string') throw new Error('Format respons FastAPI tidak valid');

    res.json({ data: { answer: data.answer, fallback: false, whatsapp_url: waUrl } });
  } catch (err) {
    console.error('[chat] fallback:', err.message);
    fallback();
  }
});

export default r;
