import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FAQ_TOPICS,
  createFaqSchema,
  faqStatusPatchSchema,
  sortFaqEntries,
  toPublicFaq,
  updateFaqSchema,
} from './faq.js';

test('FAQ_TOPICS contains exactly 15 closed topics', () => {
  assert.equal(FAQ_TOPICS.length, 15);
  assert.equal(FAQ_TOPICS[0], 'jenis_kost');
  assert.equal(FAQ_TOPICS[14], 'lainnya');
});

test('createFaqSchema validates limits and rejects unknown fields', () => {
  const valid = createFaqSchema.parse({
    topic: 'listrik',
    question: 'Apakah listrik termasuk harga kamar?',
    answer: 'Ya, pemakaian listrik standar sudah termasuk.',
  });
  assert.equal(valid.topic, 'listrik');

  assert.throws(() =>
    createFaqSchema.parse({
      topic: 'tidak_valid',
      question: 'Tanya',
      answer: 'Jawab',
    }),
  );

  assert.throws(() =>
    createFaqSchema.parse({
      topic: 'listrik',
      question: 'Tanya',
      answer: 'Jawab',
      extra_field: 'larang',
    }),
  );
});

test('updateFaqSchema and faqStatusPatchSchema reject empty payloads', () => {
  assert.throws(() => updateFaqSchema.parse({}));
  assert.throws(() => faqStatusPatchSchema.parse({}));
  assert.deepEqual(faqStatusPatchSchema.parse({ status: 'verified', active: true }), {
    status: 'verified',
    active: true,
  });
});

test('sortFaqEntries orders deterministically by topic list then id and toPublicFaq strips source_note', () => {
  const sorted = sortFaqEntries([
    { id: 10, topic: 'listrik', question: 'Q2', answer: 'A2', source_note: 'internal' },
    { id: 2, topic: 'jenis_kost', question: 'Q1', answer: 'A1', source_note: 'wawancara' },
    { id: 5, topic: 'listrik', question: 'Q3', answer: 'A3', source_note: null },
  ]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    [2, 5, 10],
  );
  const pub = toPublicFaq(sorted[0]);
  assert.equal('source_note' in pub, false);
  assert.equal(pub.topic, 'jenis_kost');
});

test('SQL seed 001_faq_from_ai_kb_draft.sql is additive, idempotent, draft-only, and schema-valid', () => {
  const seedUrl = new URL('../../db/seeds/001_faq_from_ai_kb_draft.sql', import.meta.url);
  const rawSql = readFileSync(seedUrl, 'utf8');
  const sql = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  assert.match(sql, /\bBEGIN\s*;/i);
  assert.match(sql, /\bCOMMIT\s*;/i);
  assert.match(sql, /\bWHERE\s+NOT\s+EXISTS\b/i);
  assert.doesNotMatch(sql, /\b(DELETE|DROP|TRUNCATE|UPDATE|ALTER)\b/i);
  assert.doesNotMatch(sql, /'verified'/i);
  assert.doesNotMatch(rawSql, /mamikos/i);

  const tupleRe =
    /\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*(true|false)\s*,\s*'([^']*)'\s*\)/g;
  const rows = [];
  for (const m of sql.matchAll(tupleRe)) {
    rows.push({
      topic: m[1],
      question: m[2],
      answer: m[3],
      status: m[4],
      active: m[5] === 'true',
      source_note: m[6],
    });
  }

  assert.equal(rows.length, 19);

  const coveredTopics = new Set();
  const seenKeys = new Set();
  for (const row of rows) {
    const parsed = createFaqSchema.parse(row);
    assert.equal(parsed.status, 'draft');
    assert.equal(parsed.active, true);
    assert.doesNotMatch(parsed.question, /\d{9,}/);
    assert.doesNotMatch(parsed.answer, /\d{9,}/);

    coveredTopics.add(parsed.topic);
    const key = `${parsed.topic}::${parsed.question.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    assert.equal(seenKeys.has(key), false, `Duplicate FAQ seed key: ${key}`);
    seenKeys.add(key);
  }

  for (const topic of FAQ_TOPICS) {
    assert.equal(coveredTopics.has(topic), true, `Missing FAQ topic in seed: ${topic}`);
  }
});

test('SQL seed 002_faq_sync_verified_reference.sql is non-destructive, idempotent, verified, and aligned with seed 001', () => {
  const seed001Url = new URL('../../db/seeds/001_faq_from_ai_kb_draft.sql', import.meta.url);
  const seed002Url = new URL('../../db/seeds/002_faq_sync_verified_reference.sql', import.meta.url);

  const stripComments = (text) =>
    text
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');

  const raw001 = readFileSync(seed001Url, 'utf8');
  const sql001 = stripComments(raw001);
  const draftKeys = new Set();
  const tuple001Re =
    /\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*(true|false)\s*,\s*'([^']*)'\s*\)/g;
  for (const m of sql001.matchAll(tuple001Re)) {
    draftKeys.add(`${m[1]}::${m[2].trim().toLowerCase().replace(/\s+/g, ' ')}`);
  }

  const raw002 = readFileSync(seed002Url, 'utf8');
  const sql002 = stripComments(raw002);

  assert.match(sql002, /\bBEGIN\s*;/i);
  assert.match(sql002, /\bCOMMIT\s*;/i);
  assert.match(sql002, /\bUPDATE\s+faq_entries\b/i);
  assert.match(sql002, /\bINSERT\s+INTO\s+faq_entries\b/i);
  assert.match(sql002, /\bWHERE\s+NOT\s+EXISTS\b/i);
  assert.doesNotMatch(sql002, /\b(DELETE|DROP|TRUNCATE|ALTER|CREATE)\b/i);
  assert.doesNotMatch(raw002, /mamikos/i);

  const expectedNote = 'Disalin dari FAQ terverifikasi web acuan, 17 Des 2026';
  assert.equal(sql002.includes(`'${expectedNote}'`), true);

  const tuple002Re =
    /\(\s*'([^']*)'\s*,\s*(NULL|'([^']*)')\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/g;
  const rows = [];
  for (const m of sql002.matchAll(tuple002Re)) {
    rows.push({
      topic: m[1],
      legacy_question: m[2] === 'NULL' ? null : m[3],
      question: m[4],
      answer: m[5],
    });
  }

  assert.equal(rows.length, 19);

  const coveredTopics = new Set();
  const seenKeys = new Set();
  let matchedDraftCount = 0;

  for (const row of rows) {
    const parsed = createFaqSchema.parse({
      topic: row.topic,
      question: row.question,
      answer: row.answer,
      status: 'verified',
      active: true,
      source_note: expectedNote,
    });

    assert.doesNotMatch(parsed.question, /\d{9,}/);
    assert.doesNotMatch(parsed.answer, /\d{9,}/);

    if (row.legacy_question !== null) {
      const legacyKey = `${row.topic}::${row.legacy_question.trim().toLowerCase().replace(/\s+/g, ' ')}`;
      assert.equal(
        draftKeys.has(legacyKey),
        true,
        `legacy_question not found in seed 001: ${legacyKey}`,
      );
      matchedDraftCount += 1;
    }

    coveredTopics.add(parsed.topic);
    const key = `${parsed.topic}::${parsed.question.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    assert.equal(seenKeys.has(key), false, `Duplicate FAQ reference seed key: ${key}`);
    seenKeys.add(key);
  }

  assert.equal(matchedDraftCount, 18);
  for (const topic of FAQ_TOPICS) {
    assert.equal(coveredTopics.has(topic), true, `Missing FAQ topic in seed 002: ${topic}`);
  }

  const dpEntry = rows.find((r) => r.question === 'Apakah ada DP atau deposit (uang jaminan)?');
  assert.ok(dpEntry);
  assert.equal(dpEntry.answer, 'Tidak ada DP maupun deposit/uang jaminan.');

  const midMonthEntry = rows.find((r) => r.question === 'Bagaimana pembayaran bila masuk di tengah bulan?');
  assert.ok(midMonthEntry);
  assert.equal(midMonthEntry.legacy_question, null);
  assert.equal(
    midMonthEntry.answer,
    'Masuk sebelum tanggal 15 membayar penuh; masuk tanggal 15 dihitung setengah bulan.',
  );
});
