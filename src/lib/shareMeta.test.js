import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoomShareMeta,
  buildCatalogShareMeta,
  renderShareHtml,
} from './shareMeta.js';

test('buildRoomShareMeta menyusun judul, deskripsi harga/fasilitas, dan og:image sampul', () => {
  const room = {
    code: 'B-16',
    room_type: 'Non AC',
    house: 'depan',
    price_monthly: 600000,
    has_ac: false,
    facilities: [
      { id: 1, name: 'Kasur' },
      { id: 2, name: 'Lemari' },
    ],
    photos: [
      { id: 1, url: 'https://storage.googleapis.com/bucket/2.jpg', is_cover: false },
      { id: 2, url: 'https://storage.googleapis.com/bucket/cover.jpg', is_cover: true },
    ],
  };
  const property = { name: 'Kost Umik Susi' };

  const meta = buildRoomShareMeta(room, property, 'https://kost-umik-web.example.com/kamar/B-16');
  assert.equal(meta.title, 'Kamar B-16 (Non AC) | Kost Umik Susi');
  assert.equal(
    meta.description,
    'Rp600.000 per bulan. Tipe Non AC, rumah depan, tanpa AC. Fasilitas: Kasur, Lemari.',
  );
  assert.equal(meta.imageUrl, 'https://storage.googleapis.com/bucket/cover.jpg');
});

test('renderShareHtml melakukan escape HTML dan menyertakan og:image', () => {
  const html = renderShareHtml({
    siteName: 'Kost Umik Susi',
    title: 'Kamar <D-01> & "AC"',
    description: 'Rp1.000.000 per bulan.',
    imageUrl: 'https://storage.googleapis.com/bucket/cover.jpg',
    canonicalUrl: 'https://kost-umik-web.example.com/kamar/D-01',
  });

  assert.match(html, /og:title" content="Kamar &lt;D-01&gt; &amp; &quot;AC&quot;"/);
  assert.match(html, /og:image" content="https:\/\/storage\.googleapis\.com\/bucket\/cover\.jpg"/);
  assert.match(html, /twitter:card" content="summary_large_image"/);
});

test('buildCatalogShareMeta menghitung kamar tersedia dan memilih foto sampul pertama', () => {
  const meta = buildCatalogShareMeta(
    { name: 'Kost Umik Susi', address: 'Surabaya' },
    [
      { status: 'available', photos: [{ url: 'https://example.com/a.jpg', is_cover: true }] },
      { status: 'occupied', photos: [] },
    ],
    'https://kost-umik-web.example.com/',
  );

  assert.equal(meta.title, 'Katalog Kamar | Kost Umik Susi');
  assert.match(meta.description, /1 kamar tersedia/);
  assert.equal(meta.imageUrl, 'https://example.com/a.jpg');
});
