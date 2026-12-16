import test from 'node:test';
import assert from 'node:assert/strict';
import {
  containsPrivateContact,
  summarizeMaintenanceForMonth,
  validateCreateMaintenance,
  validatePatchMaintenanceStatus,
} from './maintenance.js';

test('containsPrivateContact mendeteksi nomor telepon dan email', () => {
  assert.equal(containsPrivateContact('Lampu kamar mandi berkedip'), false);
  assert.equal(containsPrivateContact('Hubungi 0812-3456-7890'), true);
  assert.equal(containsPrivateContact('Kirim ke +62 812 3456 789'), true);
  assert.equal(containsPrivateContact('Email budi@example.com'), true);
});

test('validateCreateMaintenance menolak PII, tanggal masa depan, dan lokasi tak dikenal', () => {
  const validCodes = new Set(['D-01', 'B-01']);

  const badPii = validateCreateMaintenance(
    { location: 'D-01', category: 'electricity', note: 'Telp 081234567890', reported_day: '2026-12-10' },
    { validRoomCodes: validCodes, todayWib: '2026-12-16' },
  );
  assert.equal(badPii.ok, false);

  const badDate = validateCreateMaintenance(
    { location: 'D-01', category: 'water', note: 'Keran bocor', reported_day: '2026-12-17' },
    { validRoomCodes: validCodes, todayWib: '2026-12-16' },
  );
  assert.equal(badDate.ok, false);

  const ok = validateCreateMaintenance(
    { location: '__shared__', category: 'internet', note: 'Router lantai 1 perlu restart', reported_day: '2026-12-15' },
    { validRoomCodes: validCodes, todayWib: '2026-12-16' },
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.value.status, 'reported');
});

test('validatePatchMaintenanceStatus dan summarizeMaintenanceForMonth berjalan sesuai aturan', () => {
  const badDone = validatePatchMaintenanceStatus(
    { status: 'done', done_day: '2026-12-09' },
    { reported_day: '2026-12-10' },
    { todayWib: '2026-12-16' },
  );
  assert.equal(badDone.ok, false);

  const okDone = validatePatchMaintenanceStatus(
    { status: 'done', done_day: '2026-12-12' },
    { reported_day: '2026-12-10' },
    { todayWib: '2026-12-16' },
  );
  assert.equal(okDone.ok, true);
  assert.equal(okDone.value.done_day, '2026-12-12');

  const reopen = validatePatchMaintenanceStatus(
    { status: 'in_progress', done_day: '2026-12-12' },
    { reported_day: '2026-12-10' },
    { todayWib: '2026-12-16' },
  );
  assert.equal(reopen.ok, true);
  assert.equal(reopen.value.done_day, null);

  const summary = summarizeMaintenanceForMonth(
    [
      { location: 'D-01', category: 'electricity', reported_day: '2026-11-02', status: 'done', done_day: '2026-11-04' },
      { location: 'B-01', category: 'electricity', reported_day: '2026-11-10', status: 'done', done_day: '2026-11-13' },
      { location: 'B-02', category: 'water', reported_day: '2026-11-20', status: 'reported', done_day: null },
    ],
    { start: '2026-11-01', end: '2026-11-30' },
  );
  assert.equal(summary.reported_count, 3);
  assert.equal(summary.done_count, 2);
  assert.equal(summary.pending_count, 1);
  assert.equal(summary.avg_days_to_done, 2.5);
  assert.equal(summary.by_category[0].category, 'electricity');
});
