import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CSV_DAILY_HEADER,
  CSV_STATUS_HEADER,
  buildDailyRecapCsv,
  buildStatusHistoryCsv,
  csvEscape,
} from './indicatorsCsv.js';

test('csvEscape membungkus tanda kutip dan koma sesuai RFC 4180', () => {
  assert.equal(csvEscape('biasa'), 'biasa');
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('kata "kutip"'), '"kata ""kutip"""');
});

test('buildStatusHistoryCsv menyusun 9 kolom dengan masa_uji_coba dan catatan baris terlewati', () => {
  const csv = buildStatusHistoryCsv(
    [
      {
        id: 1,
        room_id: 10,
        room_code: 'A-01',
        kind: 'status',
        from_value: 'available',
        to_value: 'occupied',
        is_demo: false,
        created_at: '2026-12-05T02:00:00.000Z',
      },
      {
        id: 2,
        room_id: 999,
        room_code: 'DEL-1',
        kind: 'status',
        from_value: 'available',
        to_value: 'occupied',
        is_demo: false,
        created_at: '2026-12-06T02:00:00.000Z',
      },
    ],
    [{ id: 10, code: 'A-01', house: 'depan', has_ac: true }],
    '2026-12-10',
  );

  const lines = csv.trim().split('\n');
  assert.equal(lines[0], CSV_STATUS_HEADER);
  assert.equal(lines[1], 'A-01,depan,ya,status,available,occupied,2026-12-05T09:00:00+07:00,tidak,ya');
  assert.match(lines[2], /^,,,keterangan,,1 baris riwayat dilewati/);
});

test('buildDailyRecapCsv mengeluarkan 4 baris sumber dan 1 baris saringan_harian per tanggal', () => {
  const csv = buildDailyRecapCsv(
    [
      { day_wib: '2026-12-15', metric: 'visit_poster', count: 7 },
      { day_wib: '2026-12-15', metric: 'filter_ac', count: 3 },
    ],
    [{ day_wib: '2026-12-15', source: 'poster', clicks: 2 }],
    '2026-12-01',
  );

  const lines = csv.trim().split('\n');
  assert.equal(lines[0], CSV_DAILY_HEADER);
  assert.equal(lines.length, 6);
  assert.equal(lines[1], '2026-12-15,poster,7,2,,tidak');
  assert.equal(lines[5], '2026-12-15,saringan_harian,,,ac=3;kmd=0;rumah=0;tersedia=0,tidak');
});
