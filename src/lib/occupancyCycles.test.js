import test from 'node:test';
import assert from 'node:assert/strict';
import {
  anniversaryOneYearAgo,
  computeOccupancyCycles,
  cycleWindow,
  summarizeCycleDays,
} from './occupancyCycles.js';

test('anniversaryOneYearAgo menjepit 29 Feb ke 28 Feb di tahun non-kabisat', () => {
  assert.equal(anniversaryOneYearAgo('2028-02-29'), '2027-02-28');
  assert.equal(anniversaryOneYearAgo('2026-12-16'), '2025-12-16');
});

test('cycleWindow menangani masa uji coba, tanggal resmi masa depan/hari ini, dan pemotongan jendela', () => {
  const now = new Date('2026-12-16T05:00:00.000Z'); // 2026-12-16 WIB

  const trial = cycleWindow(now, null);
  assert.equal(trial.status, 'ready');
  assert.equal(trial.trial, true);
  assert.equal(trial.start, '2025-12-16');
  assert.equal(trial.end, '2026-12-15');
  assert.equal(trial.year_days, 365);

  const waitingToday = cycleWindow(now, '2026-12-16');
  assert.equal(waitingToday.status, 'waiting');

  const official = cycleWindow(now, '2026-11-01');
  assert.equal(official.status, 'ready');
  assert.equal(official.trial, false);
  assert.equal(official.start, '2026-11-01');
  assert.equal(official.end, '2026-12-15');
  assert.equal(official.days, 45);
});

test('summarizeCycleDays menghitung siklus selesai, median, kekosongan berjalan, dan pemutusan unconfirmed', () => {
  const obs = [
    { day: '2026-11-01', status: 'occupied' },
    { day: '2026-11-02', status: 'available' },
    { day: '2026-11-03', status: 'available' },
    { day: '2026-11-04', status: 'occupied' }, // siklus 1: 2 hari
    { day: '2026-11-05', status: 'available' },
    { day: '2026-11-06', status: 'unconfirmed' }, // memutus rangkaian
    { day: '2026-11-07', status: 'occupied' },
    { day: '2026-11-08', status: 'available' },
    { day: '2026-11-09', status: 'available' },
    { day: '2026-11-10', status: 'available' },
    { day: '2026-11-11', status: 'available' },
    { day: '2026-11-12', status: 'occupied' }, // siklus 2: 4 hari
    { day: '2026-11-13', status: 'available' },
    { day: '2026-11-14', status: 'available' }, // masih kosong: 2 hari (tidak terpotong awal)
  ];

  const res = summarizeCycleDays(obs, 365, false);
  assert.equal(res.cycles, 2);
  assert.equal(res.median_vacant_days, 3);
  assert.equal(res.ongoing_vacant_days, 2);
  assert.equal(res.ongoing_truncated, false);
  assert.equal(res.unconfirmed_days, 1);
  assert.equal(res.annual, false);

  const truncated = summarizeCycleDays(
    [
      { day: '2026-11-01', status: 'available' },
      { day: '2026-11-02', status: 'available' },
    ],
    2,
    false,
  );
  assert.equal(truncated.cycles, 0);
  assert.equal(truncated.median_vacant_days, null);
  assert.equal(truncated.ongoing_vacant_days, 2);
  assert.equal(truncated.ongoing_truncated, true);
  assert.equal(truncated.annual, true);
});

test('computeOccupancyCycles mendeteksi review_days, isolasi demo, perawatan berulang, dan urutan deterministik', () => {
  const now = new Date('2026-11-10T05:00:00.000Z'); // end = 2026-11-09
  const rooms = [
    {
      id: 1,
      code: 'D-01',
      room_type: 'Kamar AC',
      house: 'depan',
      has_ac: true,
      status: 'occupied',
      is_active: true,
      verification_status: 'verified',
      data_source: 'admin',
    },
    {
      id: 2,
      code: 'B-01',
      room_type: 'Kamar Non-AC',
      house: 'belakang',
      has_ac: false,
      status: 'occupied',
      is_active: true,
      verification_status: 'verified',
      data_source: 'admin',
    },
    {
      id: 3,
      code: 'SIM-01',
      room_type: 'Kamar AC',
      house: 'depan',
      has_ac: true,
      status: 'available',
      is_active: true,
      verification_status: 'verified',
      data_source: 'simulated',
    },
  ];

  const statusEvents = [
    { id: 1, room_id: 1, kind: 'verified', from_value: 'draft', to_value: 'verified', is_demo: false, created_at: '2026-11-01T01:00:00Z' },
    { id: 2, room_id: 1, kind: 'status', from_value: 'unconfirmed', to_value: 'occupied', is_demo: false, created_at: '2026-11-01T02:00:00Z' },
    // Dua perubahan berbeda pada hari yang sama -> review_days
    { id: 3, room_id: 1, kind: 'status', from_value: 'occupied', to_value: 'available', is_demo: false, created_at: '2026-11-03T01:00:00Z' },
    { id: 4, room_id: 1, kind: 'status', from_value: 'available', to_value: 'occupied', is_demo: false, created_at: '2026-11-03T04:00:00Z' },
    // Event demo tidak boleh terbawa ke hari berikutnya
    { id: 5, room_id: 1, kind: 'status', from_value: 'occupied', to_value: 'available', is_demo: true, created_at: '2026-11-05T02:00:00Z' },
    { id: 6, room_id: 1, kind: 'status', from_value: 'occupied', to_value: 'occupied', is_demo: false, created_at: '2026-11-07T02:00:00Z' },

    // Kamar B-01: 1 siklus selesai (Nov 2-3 kosong, Nov 4 terisi) + 2 laporan perawatan kategori sama
    { id: 10, room_id: 2, kind: 'verified', from_value: 'draft', to_value: 'verified', is_demo: false, created_at: '2026-11-01T01:00:00Z' },
    { id: 11, room_id: 2, kind: 'status', from_value: 'unconfirmed', to_value: 'occupied', is_demo: false, created_at: '2026-11-01T02:00:00Z' },
    { id: 12, room_id: 2, kind: 'status', from_value: 'occupied', to_value: 'available', is_demo: false, created_at: '2026-11-02T02:00:00Z' },
    { id: 13, room_id: 2, kind: 'status', from_value: 'available', to_value: 'occupied', is_demo: false, created_at: '2026-11-04T02:00:00Z' },
  ];

  const maintenanceLogs = [
    { location: 'B-01', category: 'electricity', reported_day: '2026-11-02' },
    { location: 'B-01', category: 'electricity', reported_day: '2026-11-06' },
    { location: '__shared__', category: 'electricity', reported_day: '2026-11-06' },
  ];

  const result = computeOccupancyCycles({
    rooms,
    statusEvents,
    maintenanceLogs,
    maintenanceConnected: true,
    officialDataFrom: '2026-11-01',
    now,
  });

  assert.equal(result.period.status, 'ready');
  assert.equal(result.rows.length, 2); // SIM-01 dikecualikan
  assert.equal(result.rows[0].code, 'B-01'); // Urut pertama karena punya repeated_categories
  assert.equal(result.rows[0].cycles, 1);
  assert.equal(result.rows[0].median_vacant_days, 2);
  assert.equal(result.rows[0].maintenance_count, 2);
  assert.deepEqual(result.rows[0].repeated_categories, [{ category: 'electricity', count: 2 }]);

  assert.equal(result.rows[1].code, 'D-01');
  assert.deepEqual(result.rows[1].review_days, ['2026-11-03']);
  assert.equal(result.rows[1].observed_days, 7); // Nov 5 & Nov 6 terputus karena event is_demo
});
