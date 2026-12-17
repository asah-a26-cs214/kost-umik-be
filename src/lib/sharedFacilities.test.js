import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPublicSharedFacilityList,
  detectSharedFacilityQuery,
  filterRoomOnlyFacilities,
  isSharedFacility,
  isSharedFacilityName,
} from './sharedFacilities.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('isSharedFacilityName distinguishes shared facilities from room-only facilities', () => {
  for (const shared of [
    'Dapur bersama',
    'Listrik',
    'Parkir motor',
    'WiFi',
    'Wi-Fi bersama',
    'CCTV',
    'Ruang jemur',
    'Kunci gerbang untuk penghuni',
  ]) {
    assert.equal(isSharedFacilityName(shared), true, `Expected ${shared} to be shared`);
  }

  for (const roomOnly of [
    'AC',
    'Kasur',
    'Lemari',
    'Meja belajar',
    'Kamar mandi dalam',
    'Kamar mandi luar',
    'Kursi',
    'Kipas angin',
  ]) {
    assert.equal(isSharedFacilityName(roomOnly), false, `Expected ${roomOnly} to stay room-only`);
  }
});

test('filterRoomOnlyFacilities excludes both scope=shared and name-matched shared items', () => {
  const input = [
    { id: 1, name: 'AC', icon: 'snowflake', scope: 'room' },
    { id: 2, name: 'Kasur', icon: 'bed', scope: 'room' },
    { id: 3, name: 'Dapur bersama', icon: 'kitchen', scope: 'shared' },
    { id: 4, name: 'Listrik', icon: 'bolt', scope: 'shared' },
    { id: 5, name: 'Parkir motor', icon: 'motorcycle', scope: 'shared' },
    { id: 6, name: 'WiFi', icon: 'wifi', scope: 'room' }, // tetap tersaring oleh nama
    { id: 7, name: 'Taman bersama', icon: null, scope: 'shared' }, // tersaring oleh scope
  ];

  const filtered = filterRoomOnlyFacilities(input);
  assert.deepEqual(filtered, [
    { id: 1, name: 'AC', icon: 'snowflake' },
    { id: 2, name: 'Kasur', icon: 'bed' },
  ]);
  assert.equal(isSharedFacility({ name: 'Taman bersama', scope: 'shared' }), true);
});

test('buildPublicSharedFacilityList deduplicates and appends included electricity once', () => {
  const list = buildPublicSharedFacilityList({
    shared_facilities: ['Dapur bersama', 'WiFi', 'Parkir motor', 'wifi'],
    electricity_included: 'termasuk',
  });
  assert.deepEqual(list, [
    'Dapur bersama',
    'WiFi',
    'Parkir motor',
    'Listrik termasuk harga kamar',
  ]);
});

test('detectSharedFacilityQuery matches property shared facilities and unknown items accurately', () => {
  const property = {
    shared_facilities: ['Dapur bersama', 'Parkir motor', 'WiFi'],
    electricity_included: 'termasuk',
  };

  const wifiQ = detectSharedFacilityQuery('apakah ada wifi?', property);
  assert.equal(wifiQ.asked.length, 1);
  assert.equal(wifiQ.asked[0].label, 'WiFi');
  assert.equal(wifiQ.asked[0].availableInProperty, true);

  const carQ = detectSharedFacilityQuery('apakah ada parkir mobil?', property);
  assert.equal(carQ.asked.length, 1);
  assert.equal(carQ.asked[0].label, 'Parkir mobil');
  assert.equal(carQ.asked[0].availableInProperty, false);

  const overviewQ = detectSharedFacilityQuery('fasilitas bersama apa saja?', property);
  assert.equal(overviewQ.asksOverview, true);
});

test('migration 005_shared_facilities_scope.sql is transactional, additive, and non-destructive', () => {
  const sqlPath = path.resolve(__dirname, '../../db/migrations/005_shared_facilities_scope.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;/);
  assert.doesNotMatch(sql, /\b(DELETE\s+FROM|DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE)\b/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'room'/i);
  assert.match(sql, /ARRAY\['Dapur bersama', 'Parkir motor', 'WiFi'\]::text\[\]/);
});
