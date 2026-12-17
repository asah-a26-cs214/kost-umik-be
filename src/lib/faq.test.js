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
