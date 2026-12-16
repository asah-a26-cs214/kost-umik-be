import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADDRESS_MASK,
  MAX_CHAT_ANSWER_LENGTH,
  PRIVATE_MASK,
  buildChatAnswerRecord,
  formatChatAnswerRow,
  normalizeConfidence,
  redactChatAnswer,
  summarizeUnansweredTopics,
} from './chatAnswers.js';

test('redactChatAnswer menyamarkan alamat kost tanpa peka huruf besar/spasi', () => {
  const address = 'Jl. Rungkut Asri Timur No. 12, Surabaya';
  const raw = 'Kost berlokasi di jl.   rungkut asri timur  no. 12, surabaya dekat kampus.';
  const masked = redactChatAnswer(raw, address);
  assert.equal(masked, `Kost berlokasi di ${ADDRESS_MASK} dekat kampus.`);
});

test('redactChatAnswer menyamarkan tautan Maps & wa.me dan menjaga tanda baca penutup', () => {
  const raw =
    'Hubungi https://wa.me/6281234567890, atau cek https://maps.app.goo.gl/abc123. Tautan lain: wa.me/628999999999! Web: https://kostumiksusi.live.';
  const masked = redactChatAnswer(raw, null);
  assert.equal(
    masked,
    `Hubungi ${PRIVATE_MASK}, atau cek ${PRIVATE_MASK}. Tautan lain: ${PRIVATE_MASK}! Web: https://kostumiksusi.live.`,
  );
});

test('redactChatAnswer menyamarkan email dan deret >= 9 digit tetapi menjaga harga Rupiah', () => {
  const raw =
    'Harga kamar Rp700.000 sampai Rp1.250.000/bulan. Kontak admin@contoh.id atau +62 812-3456-7890, rek 1234567890.';
  const masked = redactChatAnswer(raw, null);
  assert.match(masked, /Rp700\.000/);
  assert.match(masked, /Rp1\.250\.000/);
  assert.doesNotMatch(masked, /admin@contoh\.id/);
  assert.doesNotMatch(masked, /812/);
  assert.doesNotMatch(masked, /1234567890/);
  assert.equal(
    masked,
    `Harga kamar Rp700.000 sampai Rp1.250.000/bulan. Kontak ${PRIVATE_MASK} atau ${PRIVATE_MASK}, rek ${PRIVATE_MASK}.`,
  );
});

test('redactChatAnswer memotong teks melebihi 2000 karakter dengan elipsis', () => {
  const longText = 'A'.repeat(2100);
  const masked = redactChatAnswer(longText, null);
  assert.equal(Array.from(masked).length, MAX_CHAT_ANSWER_LENGTH);
  assert.ok(masked.endsWith('…'));
});

test('normalizeConfidence menjaga rentang 0..1 dan mengembalikan null bila tidak valid', () => {
  assert.equal(normalizeConfidence(0.86234), 0.8623);
  assert.equal(normalizeConfidence(1.5), 1);
  assert.equal(normalizeConfidence(-0.2), 0);
  assert.equal(normalizeConfidence(null), null);
  assert.equal(normalizeConfidence('abc'), null);
});

test('buildChatAnswerRecord hanya menyimpan kolom sah tanpa field pengunjung', () => {
  const record = buildChatAnswerRecord({
    answer: 'Kamar A-01 Rp1.200.000 tersedia. Hubungi 081234567890.',
    intent: 'tanya_harga',
    sourceType: 'dynamic_db',
    isFallback: false,
    confidence: 0.91,
    address: 'Jl. Rungkut 1',
    // Field terlarang tidak boleh ikut masuk
    message: 'Pertanyaan rahasia pengunjung',
    session_id: 'sess-123',
    ip: '127.0.0.1',
    user_agent: 'Mozilla/5.0',
    now: new Date('2026-12-16T18:30:00.000Z'), // 2026-12-17 WIB
  });

  assert.deepEqual(Object.keys(record).sort(), [
    'answer_text',
    'confidence',
    'day_wib',
    'intent',
    'is_fallback',
    'source_type',
  ]);
  assert.equal(record.day_wib, '2026-12-17');
  assert.equal(record.intent, 'tanya_harga');
  assert.equal(record.confidence, 0.91);
  assert.doesNotMatch(record.answer_text, /081234567890/);
  assert.match(record.answer_text, /Rp1\.200\.000/);
});

test('buildChatAnswerRecord mengembalikan null bila jawaban kosong', () => {
  assert.equal(buildChatAnswerRecord({ answer: '   ' }), null);
});

test('formatChatAnswerRow memetakan baris DB ke payload admin yang rapi', () => {
  const formatted = formatChatAnswerRow({
    id: '42',
    answer_text: 'Maaf, asisten sedang tidak tersedia.',
    intent: 'fallback',
    source_type: 'fallback',
    is_fallback: true,
    confidence: 0,
    day_wib: '2026-12-16',
    created_at: new Date('2026-12-16T10:00:00.000Z'),
  });

  assert.equal(formatted.id, 42);
  assert.equal(formatted.is_fallback, true);
  assert.equal(formatted.intent_label, 'Fallback / dialihkan');
  assert.equal(formatted.source_type_label, 'Fallback / dialihkan');
  assert.equal(formatted.confidence, 0);
  assert.equal(formatted.created_at, '2026-12-16T10:00:00.000Z');
});

test('summarizeUnansweredTopics mengelompokkan fallback dan keluhan dari chat_answers', () => {
  const rows = [
    { intent: 'tanya_aturan', source_type: 'fallback', is_fallback: true },
    { intent: 'tanya_aturan', source_type: 'fallback', is_fallback: true },
    { intent: 'keluhan', source_type: 'static_kb', is_fallback: false },
    { intent: 'tanya_harga', source_type: 'dynamic_db', is_fallback: false },
    { intent: null, source_type: 'fallback', is_fallback: true },
  ];

  const topics = summarizeUnansweredTopics(rows);
  assert.equal(topics.length, 3);
  assert.deepEqual(topics[0], {
    intent: 'tanya_aturan',
    label: 'Aturan & ketentuan kost',
    no_info: 2,
    partial: 0,
    handed_off: 0,
    total: 2,
  });
  assert.deepEqual(
    topics.find((t) => t.intent === 'keluhan'),
    {
      intent: 'keluhan',
      label: 'Keluhan / bantuan pengelola',
      no_info: 0,
      partial: 0,
      handed_off: 1,
      total: 1,
    },
  );
  assert.deepEqual(
    topics.find((t) => t.intent === 'lainnya'),
    {
      intent: 'lainnya',
      label: 'Tidak tercatat',
      no_info: 1,
      partial: 0,
      handed_off: 0,
      total: 1,
    },
  );
});
