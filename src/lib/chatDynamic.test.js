import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDynamicQuery, buildDynamicAnswer } from './chatDynamic.js';

const SAMPLE_PROPERTY = {
  name: 'Kost Umik Susi',
  address: 'Jl. Medokan Asri Timur, Rungkut, Surabaya',
  latitude: -7.326,
  longitude: 112.79,
  whatsapp_number: '6281310892977',
};

const SAMPLE_ROOMS = [
  {
    code: 'A1',
    room_type: 'Tipe A (AC)',
    house: 'depan',
    price_monthly: 1100000,
    has_ac: true,
    size_m2: 12,
    status: 'available',
    facilities: [{ name: 'AC' }, { name: 'WiFi' }, { name: 'Kamar mandi dalam' }, { name: 'Kasur' }],
  },
  {
    code: 'A2',
    room_type: 'Tipe A (AC)',
    house: 'depan',
    price_monthly: 1150000,
    has_ac: true,
    size_m2: 12,
    status: 'occupied',
    facilities: [{ name: 'AC' }, { name: 'WiFi' }, { name: 'Kamar mandi dalam' }],
  },
  {
    code: 'B1',
    room_type: 'Tipe B (Non-AC)',
    house: 'belakang',
    price_monthly: 650000,
    has_ac: false,
    size_m2: 9,
    status: 'available',
    facilities: [{ name: 'WiFi' }, { name: 'Kasur' }, { name: 'Lemari' }],
  },
];

test('analyzeDynamicQuery leaves pure policy question for Static KB RAG', () => {
  const analysis = analyzeDynamicQuery('Aturan jam malam dan tamu menginap bagaimana?', SAMPLE_ROOMS, SAMPLE_PROPERTY);
  assert.equal(analysis.isDynamicIntent, false);
});

test('buildDynamicAnswer filters rooms by budget and AC', () => {
  const analysis = analyzeDynamicQuery('Cari kamar budget maksimal 800 ribu', SAMPLE_ROOMS, SAMPLE_PROPERTY);
  assert.equal(analysis.isDynamicIntent, true);
  assert.equal(analysis.budgetMax, 800000);
  const res = buildDynamicAnswer(analysis, SAMPLE_ROOMS, SAMPLE_PROPERTY, 'https://wa.me/6281310892977');
  assert.equal(res.handled, true);
  assert.equal(res.matchedRooms.length, 1);
  assert.equal(res.matchedRooms[0].code, 'B1');
});

test('buildDynamicAnswer compares two rooms from DB', () => {
  const analysis = analyzeDynamicQuery('Bandingkan kamar A1 dan B1', SAMPLE_ROOMS, SAMPLE_PROPERTY);
  const res = buildDynamicAnswer(analysis, SAMPLE_ROOMS, SAMPLE_PROPERTY, null);
  assert.equal(res.handled, true);
  assert.equal(res.matchedRooms.length, 2);
  assert.match(res.answer, /Selisih harga/i);
});

test('buildDynamicAnswer rejects outside region honestly without fabrication', () => {
  const analysis = analyzeDynamicQuery('Ada kost di Bandung?', SAMPLE_ROOMS, SAMPLE_PROPERTY);
  const res = buildDynamicAnswer(analysis, SAMPLE_ROOMS, SAMPLE_PROPERTY, null);
  assert.equal(res.handled, true);
  assert.match(res.answer, /Rungkut/i);
  assert.match(res.answer, /Bandung/i);
});
