import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_PUBLIC_WEB_URL,
  resolveDefaultPublicWebUrl,
  resolveRequestWebBaseUrl,
} from './publicWebUrl.js';
import {
  DEFAULT_ROOM_WA_TEMPLATE,
  buildGeneralWaMessage,
  buildWaMessage,
  buildWaUrl,
} from '../property.js';

test('resolveDefaultPublicWebUrl memprioritaskan domain kustom dibanding a.run.app dan localhost', () => {
  const origins = [
    'https://kost-umik-web-occyelso6q-et.a.run.app',
    'http://localhost:5173',
    'https://kostumiksusi.live/',
    'https://kost-umik-web-386787492191.asia-southeast1.run.app',
  ];
  assert.equal(resolveDefaultPublicWebUrl(origins), 'https://kostumiksusi.live');
});

test('resolveDefaultPublicWebUrl fallback ke domain non-localhost atau FALLBACK_PUBLIC_WEB_URL', () => {
  assert.equal(
    resolveDefaultPublicWebUrl(['http://localhost:5173', 'https://staging.a.run.app']),
    'https://staging.a.run.app',
  );
  assert.equal(resolveDefaultPublicWebUrl(['http://localhost:5173']), FALLBACK_PUBLIC_WEB_URL);
  assert.equal(resolveDefaultPublicWebUrl([]), FALLBACK_PUBLIC_WEB_URL);
});

test('resolveRequestWebBaseUrl memakai x-forwarded-host valid dan fallback bila kosong/tidak valid', () => {
  const mockReq = (headers) => ({
    get(name) {
      return headers[name.toLowerCase()] || '';
    },
  });

  assert.equal(
    resolveRequestWebBaseUrl(
      mockReq({ 'x-forwarded-host': 'kostumiksusi.live', 'x-forwarded-proto': 'https' }),
      'https://fallback.example.com',
    ),
    'https://kostumiksusi.live',
  );
  assert.equal(
    resolveRequestWebBaseUrl(mockReq({}), 'https://kostumiksusi.live/'),
    'https://kostumiksusi.live',
  );
  assert.equal(
    resolveRequestWebBaseUrl(
      mockReq({ 'x-forwarded-host': 'evil.com/path' }),
      'https://kostumiksusi.live',
    ),
    'https://kostumiksusi.live',
  );
});

test('buildWaMessage halaman kamar selalu memakai template acuan walau wa_message_template lama terisi', () => {
  const text = buildWaMessage(
    {
      name: 'Kost Umik Susi',
      whatsapp_number: '6281310892977',
      wa_message_template: 'Halo pengelola 👋 kamar {kode} ({tipe}) harga {harga}',
    },
    { code: 'A-1', room_type: 'AC', house: 'depan', price_monthly: 1000000 },
    { webBaseUrl: 'https://kostumiksusi.live' },
  );

  assert.equal(
    text,
    'Halo, saya ingin bertanya tentang kamar A-1 (AC) di Kost Umik Susi. Apakah kamar ini masih tersedia?\nhttps://kostumiksusi.live/kamar/A-1',
  );
  assert.doesNotMatch(text, /Rp|1\.000\.000|Bangunan|👋|🙏|\*/);
  assert.match(DEFAULT_ROOM_WA_TEMPLATE, /\{kode\}.*\{tipe\}.*\{kost\}/);
});

test('buildWaMessage halaman kamar menangani room_type kosong dengan rapi', () => {
  const text = buildWaMessage(
    { name: 'Kost Umik Susi', whatsapp_number: '6281310892977' },
    { code: 'B-10', room_type: '' },
    { webBaseUrl: 'https://kostumiksusi.live' },
  );

  assert.equal(
    text,
    'Halo, saya ingin bertanya tentang kamar B-10 di Kost Umik Susi. Apakah kamar ini masih tersedia?\nhttps://kostumiksusi.live/kamar/B-10',
  );
});

test('buildWaMessage tautan umum katalog sesuai acuan tanpa emoji', () => {
  assert.equal(
    buildGeneralWaMessage('Kost Umik Susi'),
    'Halo, saya ingin bertanya tentang kamar di Kost Umik Susi.',
  );

  const text = buildWaMessage({ name: 'Kost Umik Susi', whatsapp_number: '6281310892977' }, null);
  assert.equal(text, 'Halo, saya ingin bertanya tentang kamar di Kost Umik Susi.');
  assert.doesNotMatch(text, /👋|🙏/);
});

test('buildWaUrl menghasilkan tautan wa.me lengkap dan null saat nomor kosong', () => {
  assert.equal(buildWaUrl({ name: 'Kost Umik Susi', whatsapp_number: '' }), null);

  const url = buildWaUrl(
    { name: 'Kost Umik Susi', whatsapp_number: '+62 813-1089-2977' },
    { code: 'A-1', room_type: 'AC' },
    { webBaseUrl: 'https://kostumiksusi.live' },
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://wa.me');
  assert.equal(parsed.pathname, '/6281310892977');
  assert.equal(
    parsed.searchParams.get('text'),
    'Halo, saya ingin bertanya tentang kamar A-1 (AC) di Kost Umik Susi. Apakah kamar ini masih tersedia?\nhttps://kostumiksusi.live/kamar/A-1',
  );
});
