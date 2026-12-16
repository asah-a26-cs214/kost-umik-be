import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOwnerSummary,
  parseSummaryMonth,
  trialStatusForMonth,
} from './ownerSummary.js';

const NOW = new Date('2026-12-16T08:00:00.000Z'); // 2026-12-16 15:00 WIB

test('parseSummaryMonth menangani default, bulan valid, dan bulan tidak sah', () => {
  const curr = parseSummaryMonth(undefined, NOW);
  assert.equal(curr.month, '2026-12');
  assert.equal(curr.is_current, true);
  assert.equal(curr.reference_day, '2026-12-16');
  assert.equal(curr.next, null);
  assert.equal(curr.previous, '2026-11');
  assert.equal(curr.invalid_requested, false);

  const prev = parseSummaryMonth('2026-11', NOW);
  assert.equal(prev.month, '2026-11');
  assert.equal(prev.is_current, false);
  assert.equal(prev.reference_day, '2026-11-30');
  assert.equal(prev.next, '2026-12');
  assert.equal(prev.invalid_requested, false);

  const future = parseSummaryMonth('2027-01', NOW);
  assert.equal(future.month, '2026-12');
  assert.equal(future.invalid_requested, true);

  const bad = parseSummaryMonth('invalid', NOW);
  assert.equal(bad.month, '2026-12');
  assert.equal(bad.invalid_requested, true);
});

test('trialStatusForMonth mengelompokkan unset, trial, partial, dan official', () => {
  const dec = parseSummaryMonth('2026-12', NOW);
  assert.equal(trialStatusForMonth(dec, null), 'unset');
  assert.equal(trialStatusForMonth(dec, '2027-01-01'), 'trial');
  assert.equal(trialStatusForMonth(dec, '2026-12-10'), 'partial');
  assert.equal(trialStatusForMonth(dec, '2026-12-01'), 'official');
});

test('computeOwnerSummary menghitung kamar, perpindahan, kosong terlama, trafik, chat, dan saran', () => {
  const month = parseSummaryMonth('2026-12', NOW);
  const summary = computeOwnerSummary(
    {
      rooms: [
        {
          id: 1,
          code: 'A-01',
          status: 'available',
          is_active: true,
          verification_status: 'verified',
          data_source: 'admin',
          updated_at: '2026-12-02T05:00:00.000Z',
        },
        {
          id: 2,
          code: 'A-02',
          status: 'occupied',
          is_active: true,
          verification_status: 'verified',
          data_source: 'admin',
          updated_at: '2026-12-10T05:00:00.000Z',
        },
        {
          id: 3,
          code: 'SIM-1',
          status: 'available',
          is_active: true,
          verification_status: 'verified',
          data_source: 'simulated',
          updated_at: '2026-12-01T05:00:00.000Z',
        },
      ],
      statusEvents: [
        {
          id: 10,
          room_id: 2,
          kind: 'status',
          from_value: 'available',
          to_value: 'occupied',
          is_demo: false,
          created_at: '2026-12-10T05:00:00.000Z',
        },
        {
          id: 11,
          room_id: 1,
          kind: 'status',
          from_value: 'occupied',
          to_value: 'available',
          is_demo: false,
          created_at: '2026-12-05T05:00:00.000Z',
        },
      ],
      visitMetricRows: [
        { day_wib: '2026-12-11', metric: 'visit_poster', count: 5 },
        { day_wib: '2026-12-12', metric: 'visit_langsung', count: 10 },
      ],
      waClickRows: [
        { source: 'poster', clicks: 2 },
        { source: 'langsung', clicks: 3 },
      ],
      chatEvents: [
        { day_wib: '2026-12-12', source_type: 'dynamic_db', is_fallback: false },
        { day_wib: '2026-12-13', source_type: 'fallback', is_fallback: true },
      ],
      officialDataFrom: '2026-12-01',
    },
    month,
  );

  assert.equal(summary.rooms.counted, 2);
  assert.equal(summary.rooms.available, 1);
  assert.equal(summary.rooms.occupied, 1);
  assert.equal(summary.movements.move_ins, 1);
  assert.equal(summary.movements.move_outs, 1);
  assert.equal(summary.longest_vacant.length, 1);
  assert.equal(summary.longest_vacant[0].code, 'A-01');
  assert.equal(summary.longest_vacant[0].days, 11);
  assert.equal(summary.traffic.total_visits, 15);
  assert.equal(summary.traffic.total_clicks, 5);
  assert.equal(summary.chat.total, 2);
  assert.equal(summary.action_brief.state, 'official');
  assert.deepEqual(
    summary.action_brief.actions.map((a) => a.kind),
    ['promotion', 'faq'],
  );
});
