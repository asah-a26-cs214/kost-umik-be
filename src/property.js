import { query } from './db.js';
import { config } from './config.js';

export const DEFAULT_ROOM_WA_TEMPLATE =
  'Halo, saya ingin bertanya tentang kamar {kode} ({tipe}) di {kost}. Apakah kamar ini masih tersedia?';

export function buildGeneralWaMessage(propertyName = 'Kost Umik Susi') {
  const name = String(propertyName || '').trim() || 'Kost Umik Susi';
  return `Halo, saya ingin bertanya tentang kamar di ${name}.`;
}

export async function getProperty() {
  const { rows } = await query(`
    SELECT id, name, address, maps_url, latitude, longitude,
           whatsapp_number, wa_message_template,
           gender, electricity_included, shared_facilities,
           to_char(official_data_from, 'YYYY-MM-DD') AS official_data_from,
           updated_at
    FROM property_settings
    WHERE id = 1
  `);
  return rows[0] ?? null;
}

/** Data properti untuk publik. Template pesan dan tanggal mulai data resmi disembunyikan. */
export function toPublicProperty(property) {
  if (!property) return null;
  const { id, updated_at, wa_message_template, official_data_from, ...rest } = property;
  return rest;
}

export function buildRoomDetailUrl(code, webBaseUrl = config.publicWebUrl) {
  const base = String(webBaseUrl || '').trim().replace(/\/$/, '');
  if (!base || !code) return '';
  return `${base}/kamar/${encodeURIComponent(code)}`;
}

function formatPriceMonthly(price) {
  if (!Number.isFinite(Number(price))) return '-';
  return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(price))} / bulan`;
}

function formatHouseSuffix(house) {
  if (!house) return '';
  const clean = String(house).trim();
  if (!clean) return '';
  const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1);
  return ` (Bangunan ${capitalized})`;
}

/**
 * Membentuk teks pesan WhatsApp yang singkat dan jelas sesuai katalog publik:
 * - Tautan umum: "Halo, saya ingin bertanya tentang kamar di {kost}."
 * - Halaman kamar: "Halo, saya ingin bertanya tentang kamar {kode} ({tipe}) di {kost}. Apakah kamar ini masih tersedia?"
 *   diikuti baris terakhir berisi tautan publik kamar (tanpa emoji, tanpa harga).
 */
export function buildWaMessage(property, room = null, { webBaseUrl = config.publicWebUrl } = {}) {
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';
  if (!room) return buildGeneralWaMessage(propertyName);

  const roomUrl = buildRoomDetailUrl(room.code, webBaseUrl);
  const roomType = String(room.room_type || '').trim();
  const rawTemplate = (property?.wa_message_template || '').trim();
  const hasRoomPlaceholders = /\{(kode|code|tipe|room_type)\}/i.test(rawTemplate);

  let text;
  if (hasRoomPlaceholders) {
    const priceText = formatPriceMonthly(room.price_monthly);
    const houseSuffix = formatHouseSuffix(room.house);
    text = rawTemplate
      .replaceAll('{kode}', room.code)
      .replaceAll('{code}', room.code)
      .replaceAll('{tipe}', roomType)
      .replaceAll('{room_type}', roomType)
      .replaceAll('{bangunan}', houseSuffix)
      .replaceAll('{harga}', priceText)
      .replaceAll('{kost}', propertyName)
      .replaceAll('{nama_kost}', propertyName)
      .replaceAll('{url}', roomUrl)
      .trim();
  } else {
    const typePart = roomType ? ` (${roomType})` : '';
    text = `Halo, saya ingin bertanya tentang kamar ${room.code}${typePart} di ${propertyName}. Apakah kamar ini masih tersedia?`;
  }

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
