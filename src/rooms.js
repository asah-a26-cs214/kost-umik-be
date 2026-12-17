import { config } from './config.js';
import { effectivePublicAvailableFrom } from './lib/wibDate.js';
import { filterRoomOnlyFacilities } from './lib/sharedFacilities.js';

/**
 * Query dasar kamar lengkap dengan fasilitas dan foto (JSON agregat).
 * Tambahkan WHERE / ORDER BY setelah string ini.
 */
export const ROOM_SELECT = `
SELECT r.id, r.code, r.room_type, r.house, r.price_monthly, r.has_ac,
       r.size_m2::float AS size_m2, r.description, r.status,
       to_char(r.available_from, 'YYYY-MM-DD') AS available_from,
       r.is_active, r.verification_status, r.updated_at,
       COALESCE((
         SELECT json_agg(json_build_object('id', f.id, 'name', f.name, 'icon', f.icon, 'scope', f.scope)
                         ORDER BY f.name)
         FROM room_facilities rf
         JOIN facilities f ON f.id = rf.facility_id
         WHERE rf.room_id = r.id
       ), '[]'::json) AS facilities,
       COALESCE((
         SELECT json_agg(json_build_object('id', p.id, 'storage_path', p.storage_path,
                                           'is_cover', p.is_cover, 'sort_order', p.sort_order)
                         ORDER BY p.sort_order, p.id)
         FROM room_photos p
         WHERE p.room_id = r.id
       ), '[]'::json) AS photos
FROM rooms r`;

export function fileUrl(storagePath) {
  if (/^https?:\/\//i.test(storagePath)) return storagePath;
  if (config.gcsBucketName) {
    const base = config.gcsPublicBaseUrl || `https://storage.googleapis.com/${config.gcsBucketName}`;
    return `${base}/${storagePath}`;
  }
  return `${config.publicBaseUrl}/uploads/${storagePath}`;
}

/** Bentuk respons kamar. Field internal hanya ikut jika admin = true. */
export function mapRoom(row, { admin = false } = {}) {
  const room = {
    id: row.id,
    code: row.code,
    room_type: row.room_type,
    house: row.house,
    price_monthly: row.price_monthly,
    has_ac: row.has_ac,
    size_m2: row.size_m2,
    description: row.description,
    status: row.status,
    available_from: admin
      ? (row.available_from ?? null)
      : effectivePublicAvailableFrom(row.available_from, row.status),
    updated_at: row.updated_at,
    facilities: filterRoomOnlyFacilities(row.facilities),
    photos: row.photos.map((p) => ({
      id: p.id,
      url: fileUrl(p.storage_path),
      is_cover: p.is_cover,
      sort_order: p.sort_order,
    })),
  };

  if (admin) {
    room.is_active = row.is_active;
    room.verification_status = row.verification_status;
  }
  return room;
}
