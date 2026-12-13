import { query } from './db.js';
import { config } from './config.js';

export const DEFAULT_ROOM_WA_TEMPLATE =
  'Halo, saya ingin bertanya tentang kamar {kode} ({tipe}) di {kost}. Apakah kamar ini masih tersedia?';
const GENERIC_TEMPLATE = 'Halo, saya ingin bertanya tentang kamar kost.';

export async function getProperty() {
  const { rows } = await query('SELECT * FROM property_settings WHERE id = 1');
  return rows[0] ?? null;
}

/** Data properti untuk publik. Template pesan disembunyikan karena dipakai di server. */
export function toPublicProperty(property) {
  if (!property) return null;
  const { id, updated_at, wa_message_template, ...rest } = property;
  return rest;
}

export function buildRoomDetailUrl(code, webBaseUrl = config.publicWebUrl) {
  const base = String(webBaseUrl || '').trim().replace(/\/$/, '');
  if (!base || !code) return '';
  return `${base}/kamar/${encodeURIComponent(code)}`;
}

/**
 * Membentuk teks pesan WhatsApp yang selalu memuat kode, tipe kamar, nama kost,
 * dan tautan halaman detail kamar agar WhatsApp menampilkan rich preview.
 */
export function buildWaMessage(property, room = null, { webBaseUrl = config.publicWebUrl } = {}) {
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';
  if (!room) return GENERIC_TEMPLATE;

  const roomUrl = buildRoomDetailUrl(room.code, webBaseUrl);
  const rawTemplate = (property?.wa_message_template || '').trim();
  const hasRoomPlaceholders = /\{(kode|code|tipe|room_type)\}/i.test(rawTemplate);
  const baseTemplate = hasRoomPlaceholders ? rawTemplate : DEFAULT_ROOM_WA_TEMPLATE;

  let text = baseTemplate
    .replaceAll('{kode}', room.code)
    .replaceAll('{code}', room.code)
    .replaceAll('{tipe}', room.room_type)
    .replaceAll('{room_type}', room.room_type)
    .replaceAll('{kost}', propertyName)
    .replaceAll('{nama_kost}', propertyName)
    .replaceAll('{url}', roomUrl)
    .trim();

  if (roomUrl && !text.includes(roomUrl)) {
    text = `${text}\n${roomUrl}`;
  }

  return text;
}

/** Tautan wa.me dengan pesan template yang memuat kode, tipe kamar, dan URL detail (FR-04). */
export function buildWaUrl(property, room = null, options = {}) {
  const phone = String(property?.whatsapp_number || '').replace(/[^0-9]/g, '');
  if (!phone) return null;

  const text = buildWaMessage(property, room, options);
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
