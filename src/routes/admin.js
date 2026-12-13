import { Router } from 'express';
import { z } from 'zod';
import { query, withTx } from '../db.js';
import { ROOM_SELECT, mapRoom, fileUrl } from '../rooms.js';
import { HttpError } from '../errors.js';
import { getProperty } from '../property.js';
import { upload, checkImageSignature, storeUploadedFiles, removeStored } from '../lib/upload.js';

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
  await client.query('DELETE FROM room_facilities WHERE room_id = $1', [roomId]);
  if (facilityIds.length) {
    await client.query(
      'INSERT INTO room_facilities (room_id, facility_id) SELECT $1, UNNEST($2::int[])',
      [roomId, facilityIds],
    );
  }
}

async function fetchRoom(id) {
  const { rows } = await query(`${ROOM_SELECT} WHERE r.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, 'Kamar tidak ditemukan');
  return mapRoom(rows[0], { admin: true });
}

// GET /api/admin/summary  (dashboard ringkasan, FR-15)
r.get('/summary', async (_req, res) => {
  const { rows: [summary] } = await query(`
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
    FROM rooms`);

  const { rows: unconfirmedRooms } = await query(`
    SELECT code, room_type, status, verification_status
    FROM rooms
    WHERE is_active
      AND (
        verification_status IS DISTINCT FROM 'verified'
        OR status IS NULL
        OR status NOT IN ('available', 'occupied')
      )
    ORDER BY code`);

  res.json({ data: summary, unconfirmed_rooms: unconfirmedRooms });
});

// GET /api/admin/facilities
r.get('/facilities', async (_req, res) => {
  const { rows } = await query('SELECT id, name, icon FROM facilities ORDER BY name');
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

  let roomId;
  try {
    roomId = await withTx(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO rooms
           (code, room_type, house, price_monthly, has_ac, size_m2, description,
            status, verification_status, data_source, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'admin', now())
         RETURNING id`,
        [
          body.code,
          body.room_type,
          body.house,
          body.price_monthly,
          body.has_ac ?? false,
          body.size_m2 ?? null,
          body.description ?? null,
          body.status ?? 'unconfirmed',
          body.verification_status ?? 'draft',
        ],
      );
      const id = rows[0].id;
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

  const sets = [];
  const params = [];
  for (const col of UPDATABLE_COLUMNS) {
    if (body[col] !== undefined) {
      params.push(body[col]);
      sets.push(`${col} = $${params.length}`);
    }
  }

  try {
    await withTx(async (client) => {
      const { rowCount } = await client.query('SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE', [id]);
      if (!rowCount) throw new HttpError(404, 'Kamar tidak ditemukan');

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

// PATCH /api/admin/rooms/:id/status  (FR-14, ubah status cepat)
r.patch('/rooms/:id/status', async (req, res) => {
  const id = parseId(req.params.id);
  const { status } = z.object({ status: statusEnum }).parse(req.body);

  const { rowCount } = await query('UPDATE rooms SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
  if (!rowCount) throw new HttpError(404, 'Kamar tidak ditemukan');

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
});

// PUT /api/admin/property
r.put('/property', async (req, res) => {
  const b = propertyBody.parse(req.body);

  await query(
    `INSERT INTO property_settings
       (id, name, address, maps_url, latitude, longitude, whatsapp_number, wa_message_template, updated_at)
     VALUES (1, $1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       address = EXCLUDED.address,
       maps_url = EXCLUDED.maps_url,
       latitude = EXCLUDED.latitude,
       longitude = EXCLUDED.longitude,
       whatsapp_number = EXCLUDED.whatsapp_number,
       wa_message_template = EXCLUDED.wa_message_template,
       updated_at = now()`,
    [
      b.name,
      b.address,
      b.maps_url ?? null,
      b.latitude ?? null,
      b.longitude ?? null,
      b.whatsapp_number ?? null,
      b.wa_message_template ?? null,
    ],
  );

  res.json({ data: await getProperty() });
});

export default r;
