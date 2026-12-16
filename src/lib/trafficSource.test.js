import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRAFFIC_SOURCES,
  buildVisitMetricKeys,
  normalizeTrafficSource,
} from './trafficSource.js';

test('normalizeTrafficSource mengembalikan sumber sah atau fallback langsung', () => {
  for (const s of TRAFFIC_SOURCES) {
    assert.equal(normalizeTrafficSource(s), s);
  }
  assert.equal(normalizeTrafficSource('instagram'), 'langsung');
  assert.equal(normalizeTrafficSource(null), 'langsung');
  assert.equal(normalizeTrafficSource(undefined), 'langsung');
});

test('buildVisitMetricKeys membangun kunci unik untuk halaman, sumber, dan saringan', () => {
  assert.deepEqual(
    buildVisitMetricKeys({ source: 'poster', page: 'katalog', filters: ['ac', 'tersedia', 'ac', 'invalid'] }),
    ['visit_poster', 'page_katalog', 'filter_ac', 'filter_tersedia'],
  );
  assert.deepEqual(
    buildVisitMetricKeys({ source: 'unknown', page: null, filters: ['rumah'] }),
    ['filter_rumah'],
  );
  assert.deepEqual(
    buildVisitMetricKeys({ source: 'bagikan', page: 'kamar', filters: [] }),
    ['visit_bagikan', 'page_kamar'],
  );
});
