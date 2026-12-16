import { z } from 'zod';

// Daftar tertutup 15 topik FAQ dalam urutan baku tampilan halaman /biaya-dan-aturan
export const FAQ_TOPICS = [
  'jenis_kost',
  'sekamar_berdua',
  'jam_malam',
  'tamu',
  'merokok',
  'hewan',
  'survei',
  'akses',
  'pembayaran',
  'jaminan',
  'fasilitas',
  'keamanan',
  'layanan',
  'listrik',
  'lainnya',
];

const TOPIC_INDEX = new Map(FAQ_TOPICS.map((topic, idx) => [topic, idx]));

export const faqTopicEnum = z.enum(FAQ_TOPICS, {
  error: 'Topik FAQ harus dipilih dari daftar topik yang tersedia.',
});

export const faqStatusEnum = z.enum(['draft', 'verified'], {
  error: 'Status verifikasi FAQ harus draft atau verified.',
});

export const createFaqSchema = z
  .object({
    topic: faqTopicEnum,
    question: z
      .string()
      .trim()
      .min(1, 'Pertanyaan wajib diisi.')
      .max(200, 'Pertanyaan maksimal 200 karakter.'),
    answer: z
      .string()
      .trim()
      .min(1, 'Jawaban wajib diisi.')
      .max(600, 'Jawaban maksimal 600 karakter.'),
    source_note: z
      .string()
      .trim()
      .max(200, 'Catatan sumber maksimal 200 karakter.')
      .nullable()
      .optional(),
    status: faqStatusEnum.optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const updateFaqSchema = z
  .object({
    topic: faqTopicEnum.optional(),
    question: z
      .string()
      .trim()
      .min(1, 'Pertanyaan wajib diisi.')
      .max(200, 'Pertanyaan maksimal 200 karakter.')
      .optional(),
    answer: z
      .string()
      .trim()
      .min(1, 'Jawaban wajib diisi.')
      .max(600, 'Jawaban maksimal 600 karakter.')
      .optional(),
    source_note: z
      .string()
      .trim()
      .max(200, 'Catatan sumber maksimal 200 karakter.')
      .nullable()
      .optional(),
    status: faqStatusEnum.optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada data FAQ yang diubah.' });

export const faqStatusPatchSchema = z
  .object({
    status: faqStatusEnum.optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.status !== undefined || v.active !== undefined, {
    message: 'Sertakan status atau active yang akan diubah.',
  });

export function sortFaqEntries(entries = []) {
  return [...entries].sort((a, b) => {
    const ta = TOPIC_INDEX.has(a.topic) ? TOPIC_INDEX.get(a.topic) : 999;
    const tb = TOPIC_INDEX.has(b.topic) ? TOPIC_INDEX.get(b.topic) : 999;
    if (ta !== tb) return ta - tb;
    return Number(a.id || 0) - Number(b.id || 0);
  });
}

/** Allowlist entri FAQ publik tanpa source_note atau metadata internal lain. */
export function toPublicFaq(row) {
  return {
    id: row.id,
    topic: row.topic,
    question: row.question,
    answer: row.answer,
    updated_at: row.updated_at,
  };
}
