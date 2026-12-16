import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCalendarMonths,
  effectivePublicAvailableFrom,
  formatWibPeriodLabel,
  isAvailableFromOverdue,
  parseIsoDate,
  validateAvailableFrom,
  wibToday,
  wibWindow30Days,
} from './wibDate.js';

test('wibToday converts UTC timestamp into UTC+7 calendar date', () => {
  // 2026-12-16T18:30:00Z = 2026-12-17 01:30 WIB
  assert.equal(wibToday(new Date('2026-12-16T18:30:00Z')), '2026-12-17');
  assert.equal(wibToday(new Date('2026-12-16T10:00:00Z')), '2026-12-16');
});

test('parseIsoDate rejects non-existent calendar dates', () => {
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('2026-13-01'), null);
  assert.equal(parseIsoDate('16-12-2026'), null);
  assert.equal(parseIsoDate('2026-12-16')?.iso, '2026-12-16');
});

test('addCalendarMonths clamps end-of-month dates cleanly', () => {
  assert.equal(addCalendarMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(addCalendarMonths('2026-12-16', 6), '2027-06-16');
});

test('wibWindow30Days spans 30 inclusive WIB days with exact formatted label', () => {
  const win = wibWindow30Days(new Date('2026-11-23T05:00:00Z'));
  assert.equal(win.start, '2026-10-25');
  assert.equal(win.end, '2026-11-23');
  assert.equal(win.days, 30);
  assert.equal(win.label, '25 Okt–23 Nov 2026 (30 hari, WIB)');
  assert.equal(win.startUtcIso, '2026-10-24T17:00:00.000Z');
  assert.equal(win.endUtcExclusiveIso, '2026-11-23T17:00:00.000Z');
});

test('formatWibPeriodLabel includes both years when window crosses year boundary', () => {
  assert.equal(
    formatWibPeriodLabel('2026-12-15', '2027-01-13', 30),
    '15 Des 2026–13 Jan 2027 (30 hari, WIB)',
  );
});

test('validateAvailableFrom enforces occupied-only, valid calendar date, and 6-month WIB range', () => {
  const now = new Date('2026-12-16T05:00:00Z');
  assert.deepEqual(validateAvailableFrom(null, 'available', now), { ok: true, value: null });
  assert.equal(validateAvailableFrom('2027-01-10', 'available', now).ok, false);
  assert.equal(validateAvailableFrom('2026-02-30', 'occupied', now).ok, false);
  assert.equal(validateAvailableFrom('2026-12-15', 'occupied', now).ok, false);
  assert.equal(validateAvailableFrom('2027-06-17', 'occupied', now).ok, false);
  assert.deepEqual(validateAvailableFrom('2027-06-16', 'occupied', now), {
    ok: true,
    value: '2027-06-16',
  });
});

test('effectivePublicAvailableFrom and isAvailableFromOverdue respect WIB today and status', () => {
  const now = new Date('2026-12-16T05:00:00Z');
  assert.equal(effectivePublicAvailableFrom('2026-12-16', 'occupied', now), '2026-12-16');
  assert.equal(effectivePublicAvailableFrom('2026-12-15', 'occupied', now), null);
  assert.equal(effectivePublicAvailableFrom('2026-12-20', 'available', now), null);
  assert.equal(isAvailableFromOverdue('2026-12-15', 'occupied', now), true);
  assert.equal(isAvailableFromOverdue('2026-12-16', 'occupied', now), false);
  assert.equal(isAvailableFromOverdue('2026-12-15', 'available', now), false);
});
