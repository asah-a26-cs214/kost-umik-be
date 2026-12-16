import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOccupancyIndicators,
  parseIndicatorFilter,
  summarizeChat30d,
  summarizeTraffic30d,
} from './indicators.js';

const NOW = new Date('2026-12-16T08:00:00.000Z');

test('parseIndicatorFilter menyaring nilai sah dan fallback aman', () => {
  assert.deepEqual(parseIndicatorFilter({}), { house: null, ac: null, period_months: 3 });
  assert.deepEqual(parseIndicatorFilter({ rumah: 'depan', ac: 'ya', periode: '6-bulan' }), {
    house: 'depan',
    ac: true,
    period_months: 6,
  });
  assert.deepEqual(parseIndicatorFilter({ rumah: 'samping', ac: 'x', periode: '99-bulan' }), {
    house: null,
    ac: null,
    period_months: 3,
  });
});

test('computeOccupancyIndicators menghitung keterisian bulanan dan kamar kosong terlama', () => {
  const filter = parseIndicatorFilter({ periode: '1-bulan' });
  const occ = computeOccupancyIndicators(
    [
      {
        id: 1,
        code: 'A-01',
        room_type: 'VIP AC',
        house: 'depan',
        has_ac: true,
        status: 'available',
        is_active: true,
        verification_status: 'verified',
        data_source: 'admin',
        updated_at: '2026-12-10T05:00:00.000Z',
      },
      {
        id: 2,
        code: 'A-02',
        room_type: 'VIP AC',
        house: 'depan',
        has_ac: true,
        status: 'occupied',
        is_active: true,
        verification_status: 'verified',
        data_source: 'admin',
        updated_at: '2026-12-10T05:00:00.000Z',
      },
    ],
    [],
    filter,
    NOW,
  );

  assert.equal(occ.has_real_verified_rooms, true);
  assert.equal(occ.has_matching_rooms, true);
  assert.equal(occ.data_recorded_since, '2026-12-10');
  assert.equal(occ.months.length, 1);
  assert.equal(occ.months[0].occupied_days, 7);
  assert.equal(occ.months[0].available_days, 7);
  assert.equal(occ.months[0].occupancy_rate, 0.5);
  assert.equal(occ.longest_vacant_room.code, 'A-01');
  assert.equal(occ.longest_vacant_room.vacant_days, 6);
});

test('summarizeTraffic30d dan summarizeChat30d menghitung agregat 30 hari', () => {
  const period = { start: '2026-11-17', end: '2026-12-16', days: 30, label: '17 Nov–16 Des 2026 (30 hari, WIB)' };
  const traffic = summarizeTraffic30d(
    [
      { metric: 'visit_poster', count: 10 },
      { metric: 'filter_ac', count: 4 },
    ],
    [{ source: 'poster', clicks: 2 }],
    period,
  );
  assert.equal(traffic.total_visits, 10);
  assert.equal(traffic.total_wa_clicks, 2);
  assert.equal(traffic.by_source.find((r) => r.source === 'poster').clicks_per_visit, 0.2);
  assert.equal(traffic.filter_usage.find((f) => f.key === 'ac').count, 4);

  const chat = summarizeChat30d(
    [
      { intent: 'tanya_ketersediaan', source_type: 'dynamic_db', is_fallback: false },
      { intent: 'fallback', source_type: 'fallback', is_fallback: true },
    ],
    period,
  );
  assert.equal(chat.total_questions, 2);
  assert.equal(chat.answered_rate, 0.5);
  assert.equal(chat.fallback_rate, 0.5);
  assert.equal(chat.unanswered_source, 'chat_events_legacy');
});

test('summarizeChat30d menghubungkan unanswered_topics ke chat_answers bila tersedia', () => {
  const period = { start: '2026-11-17', end: '2026-12-16', days: 30, label: '17 Nov–16 Des 2026 (30 hari, WIB)' };
  const chat = summarizeChat30d(
    [
      { intent: 'tanya_harga', source_type: 'dynamic_db', is_fallback: false },
      { intent: 'tanya_aturan', source_type: 'fallback', is_fallback: true },
    ],
    period,
    {
      chatAnswers: [
        { intent: 'tanya_aturan', source_type: 'fallback', is_fallback: true, confidence: 0.41 },
        { intent: 'keluhan', source_type: 'static_kb', is_fallback: false, confidence: 0.92 },
      ],
    },
  );

  assert.equal(chat.unanswered_source, 'chat_answers');
  assert.equal(chat.unanswered_topics.length, 2);
  assert.equal(chat.unanswered_topics[0].intent, 'keluhan');
  assert.equal(chat.unanswered_topics[0].handed_off, 1);
  assert.equal(chat.unanswered_topics[1].intent, 'tanya_aturan');
  assert.equal(chat.unanswered_topics[1].no_info, 1);
});
