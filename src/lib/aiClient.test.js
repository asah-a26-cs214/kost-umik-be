import test from 'node:test';
import assert from 'node:assert/strict';
import { isGradioUrl, resolveDefaultRegionFromProperty } from './aiClient.js';

test('isGradioUrl detects Hugging Face Space URLs', () => {
  assert.equal(isGradioUrl('https://revzly-kost-umik-susi-ai.hf.space'), true);
  assert.equal(isGradioUrl('http://localhost:8000'), false);
});

test('resolveDefaultRegionFromProperty resolves subdistrict from DB address', () => {
  const resolved = resolveDefaultRegionFromProperty(
    { subdistrict: 'Rungkut', source: 'catalog:rungkut' },
    { name: 'Kost Umik Susi', address: 'Jl. Teknik Kimia, Sukolilo, Surabaya' },
  );
  assert.equal(resolved.subdistrict, 'Sukolilo');
  assert.equal(resolved.nearest_campus, 'ITS');
  assert.equal(resolved.source, 'database:property_settings');
});

test('resolveDefaultRegionFromProperty falls back to coordinates when address has no subdistrict name', () => {
  const resolved = resolveDefaultRegionFromProperty(
    { subdistrict: 'Sukolilo', source: 'catalog' },
    { name: 'Kost Umik Susi', address: 'Jl. Raya Medokan', latitude: -7.3234, longitude: 112.7868 },
  );
  assert.equal(resolved.subdistrict, 'Rungkut');
  assert.equal(resolved.source, 'database:property_settings');
});
