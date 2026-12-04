import { query } from './db.js';

const DEFAULT_TEMPLATE = 'Halo, saya tertarik dengan kamar {kode} (tipe {tipe}). Apakah masih tersedia?';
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

/** Tautan wa.me dengan pesan template yang memuat kode dan tipe kamar (FR-04). */
export function buildWaUrl(property, room = null) {
  if (!property?.whatsapp_number) return null;

  const template = property.wa_message_template || DEFAULT_TEMPLATE;
  const text = room
    ? template.replaceAll('{kode}', room.code).replaceAll('{tipe}', room.room_type)
    : GENERIC_TEMPLATE;

  return `https://wa.me/${property.whatsapp_number}?text=${encodeURIComponent(text)}`;
}
