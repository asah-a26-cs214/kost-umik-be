import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRoomCompleteness } from './roomCompleteness.js';

test('summarizeRoomCompleteness mendeteksi no_photo, no_size, no_facilities, stale dan mengecualikan nonaktif/simulasi', () => {
  const now = new Date('2026-12-16T05:00:00.000Z');
  const res = summarizeRoomCompleteness(
    [
      {
        id: 1,
        code: 'D-01',
        room_type: 'Kamar AC',
        is_active: true,
        verification_status: 'verified',
        data_source: 'admin',
        photo_count: 2,
        size_m2: 9,
        facility_count: 5,
        updated_at: '2026-12-10T05:00:00.000Z',
      },
      {
        id: 2,
        code: 'B-01',
        room_type: 'Kamar Non-AC',
        is_active: true,
        verification_status: 'draft',
        data_source: 'admin',
        photo_count: 0,
        size_m2: null,
        facility_count: 0,
        updated_at: '2026-10-01T05:00:00.000Z',
      },
      {
        id: 3,
        code: 'B-02',
        room_type: 'Kamar Non-AC',
        is_active: false,
        verification_status: 'verified',
        data_source: 'admin',
        photo_count: 0,
        size_m2: null,
        facility_count: 0,
        updated_at: '2026-10-01T05:00:00.000Z',
      },
      {
        id: 4,
        code: 'SIM-01',
        room_type: 'Simulasi',
        is_active: true,
        verification_status: 'verified',
        data_source: 'simulated',
        photo_count: 0,
        size_m2: null,
        facility_count: 0,
        updated_at: '2026-10-01T05:00:00.000Z',
      },
    ],
    now,
  );

  assert.equal(res.total_incomplete, 1);
  assert.equal(res.rooms[0].code, 'B-01');
  assert.deepEqual(res.rooms[0].reasons, ['no_photo', 'no_size', 'no_facilities', 'stale']);
});
