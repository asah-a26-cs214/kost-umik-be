import test from 'node:test';
import assert from 'node:assert/strict';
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
