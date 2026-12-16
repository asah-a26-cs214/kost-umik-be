// Modul murni riwayat jawaban chatbot tersamar (spec owner-insights R4).
// Hanya memproses teks jawaban tersamar + metadata respons (intent, source_type,
// is_fallback, confidence, day_wib, created_at). TIDAK pernah menyimpan pertanyaan
// pengunjung, riwayat, session/visitor ID, IP, atau user agent.

import { wibToday } from './wibDate.js';

export const MAX_CHAT_ANSWER_LENGTH = 2000;
export const ADDRESS_MASK = '[alamat]';
export const PRIVATE_MASK = '[disamarkan]';
export const CHAT_ANSWER_RETENTION_DAYS = 90;
export const RECENT_CHAT_ANSWERS_LIMIT = 50;

export const VALID_CHAT_SOURCE_TYPES = new Set(['dynamic_db', 'static_kb', 'hybrid', 'fallback']);

export const CHAT_INTENT_LABELS = {
  tanya_harga: 'Harga & biaya kamar',
  tanya_fasilitas: 'Fasilitas kamar & kost',
  tanya_ketersediaan: 'Ketersediaan & harga kamar',
  tanya_lokasi: 'Lokasi & akses',
  tanya_aturan: 'Aturan & ketentuan kost',
  banding_kamar: 'Perbandingan kamar',
  rekomendasi_kamar: 'Rekomendasi kamar',
  rag: 'Info kost & aturan (KB)',
  keluhan: 'Keluhan / bantuan pengelola',
  sapaan_umum: 'Sapaan umum',
  di_luar_konteks: 'Di luar cakupan kost',
  fallback: 'Fallback / dialihkan',
  lainnya: 'Tidak tercatat',
};

export const CHAT_SOURCE_TYPE_LABELS = {
  dynamic_db: 'Data kamar (langsung)',
  static_kb: 'Info kost & AI',
  hybrid: 'Gabungan data kamar & AI',
  fallback: 'Fallback / dialihkan',
};

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Sembilan digit atau lebih, tiap pasangan dipisah maks satu spasi/titik/strip,
// boleh diawali "+": 0812-3456-7890, +62 812 3456 7890, 1234567890.
// Harga seperti "Rp700.000" (6 digit) atau "Rp1.250.000" (7 digit) tetap utuh.
const LONG_DIGITS_PATTERN = /\+?\d(?:[\s.-]?\d){8,}/g;
const LINK_PATTERN =
  /\bhttps?:\/\/[^\s)]+|\b(?:wa\.me|(?:maps\.app\.)?goo\.gl|g\.page|maps\.google\.[a-z.]+)\/[^\s)]*/gi;
const MASKED_LINK = /maps|goo\.gl|g\.page|wa\.me/i;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAddressPattern(address) {
  const words = String(address || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  return new RegExp(words.map(escapeRegExp).join('\\s+'), 'gi');
}

/**
 * Menyamarkan teks jawaban chatbot sebelum disimpan ke tabel `chat_answers`:
 * 1) Alamat kost dari konfigurasi -> [alamat]
 * 2) Tautan Google Maps / goo.gl / g.page / wa.me -> [disamarkan]
 * 3) Alamat email -> [disamarkan]
 * 4) Deret >= 9 digit (nomor telepon / rekening) -> [disamarkan]
 * 5) Potong maksimal 2.000 karakter Unicode dengan akhiran "…"
 */
export function redactChatAnswer(text, address = null) {
  let result = String(text ?? '');
  const addressPattern = address ? buildAddressPattern(address) : null;
  if (addressPattern) {
    result = result.replace(addressPattern, ADDRESS_MASK);
  }
  result = result.replace(LINK_PATTERN, (match) => {
    const link = match.replace(TRAILING_PUNCTUATION, '');
    return MASKED_LINK.test(link) ? `${PRIVATE_MASK}${match.slice(link.length)}` : match;
  });
  result = result.replace(EMAIL_PATTERN, PRIVATE_MASK);
  result = result.replace(LONG_DIGITS_PATTERN, PRIVATE_MASK);

  const characters = Array.from(result);
  if (characters.length > MAX_CHAT_ANSWER_LENGTH) {
    result = `${characters.slice(0, MAX_CHAT_ANSWER_LENGTH - 1).join('')}…`;
  }
  return result;
}

export function normalizeConfidence(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  if (num < 0) return 0;
  if (num > 1) return 1;
  return Math.round(num * 10000) / 10000;
}

export function normalizeIntent(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  if (!clean) return null;
  return clean.slice(0, 64);
}

export function normalizeSourceType(value, isFallback = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (VALID_CHAT_SOURCE_TYPES.has(clean)) return clean;
  return isFallback ? 'fallback' : 'static_kb';
}

export function chatIntentLabel(intent) {
  if (!intent || typeof intent !== 'string') return CHAT_INTENT_LABELS.lainnya;
  const key = intent.trim();
  return CHAT_INTENT_LABELS[key] || key || CHAT_INTENT_LABELS.lainnya;
}

export function chatSourceTypeLabel(sourceType) {
  if (!sourceType || typeof sourceType !== 'string') return 'Tidak tercatat';
  return CHAT_SOURCE_TYPE_LABELS[sourceType.trim()] || sourceType.trim();
}

/**
 * Menyusun payload aman untuk INSERT INTO chat_answers.
 * Secara sengaja mengabaikan semua field selain teks jawaban & metadata respons.
 */
export function buildChatAnswerRecord({
  answer,
  intent = null,
  sourceType = null,
  isFallback = false,
  confidence = null,
  address = null,
  now = new Date(),
}) {
  const redacted = redactChatAnswer(answer, address).trim();
  if (!redacted) return null;

  const fallbackFlag = Boolean(isFallback);
  return {
    answer_text: redacted,
    intent: normalizeIntent(intent),
    source_type: normalizeSourceType(sourceType, fallbackFlag),
    is_fallback: fallbackFlag,
    confidence: normalizeConfidence(confidence),
    day_wib: wibToday(now),
  };
}

export function formatChatAnswerRow(row) {
  if (!row) return null;
  const intent = normalizeIntent(row.intent);
  const isFallback = Boolean(row.is_fallback || row.source_type === 'fallback');
  const sourceType = normalizeSourceType(row.source_type, isFallback);
  const createdAt =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : row.created_at
        ? String(row.created_at)
        : null;

  return {
    id: Number(row.id),
    answer_text: String(row.answer_text ?? ''),
    intent,
    intent_label: chatIntentLabel(intent),
    source_type: sourceType,
    source_type_label: chatSourceTypeLabel(sourceType),
    is_fallback: isFallback,
    confidence: normalizeConfidence(row.confidence),
    day_wib: String(row.day_wib || '').slice(0, 10),
    created_at: createdAt,
  };
}

/**
 * Mengelompokkan baris 30 hari terakhir (dari `chat_answers` atau fallback `chat_events`)
 * menjadi ringkasan topik chatbot yang belum terjawab / dialihkan.
 */
export function summarizeUnansweredTopics(rows = []) {
  const byIntent = new Map();

  for (const row of rows || []) {
    const intentKey = normalizeIntent(row.intent) || 'lainnya';
    const isFallback = Boolean(row.is_fallback || row.source_type === 'fallback');
    const isPartial = row.source_type === 'partial';
    const isHandoffIntent = intentKey === 'keluhan' || intentKey === 'di_luar_konteks';

    if (isFallback) {
      const bucket = byIntent.get(intentKey) || { no_info: 0, partial: 0, handed_off: 0 };
      if (isHandoffIntent) {
        bucket.handed_off += 1;
      } else {
        bucket.no_info += 1;
      }
      byIntent.set(intentKey, bucket);
    } else if (intentKey === 'keluhan') {
      const bucket = byIntent.get(intentKey) || { no_info: 0, partial: 0, handed_off: 0 };
      bucket.handed_off += 1;
      byIntent.set(intentKey, bucket);
    } else if (isPartial) {
      const bucket = byIntent.get(intentKey) || { no_info: 0, partial: 0, handed_off: 0 };
      bucket.partial += 1;
      byIntent.set(intentKey, bucket);
    }
  }

  return [...byIntent.entries()]
    .map(([intent, counts]) => ({
      intent,
      label: chatIntentLabel(intent),
      no_info: counts.no_info,
      partial: counts.partial,
      handed_off: counts.handed_off,
      total: counts.no_info + counts.partial + counts.handed_off,
    }))
    .sort((a, b) => (b.total !== a.total ? b.total - a.total : a.intent.localeCompare(b.intent)));
}
