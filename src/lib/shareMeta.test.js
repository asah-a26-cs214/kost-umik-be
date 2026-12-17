import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoomShareMeta,
  buildCatalogShareMeta,
  renderShareHtml,
} from './shareMeta.js';

test('buildRoomShareMeta menyusun judul, deskripsi harga/fasilitas, dan og:image thumbnail terkompresi', () => {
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

  const meta = buildRoomShareMeta(room, property, 'https://kost-umik-web.example.com/kamar/B-16', {
    imageUrlOverride: 'https://kost-umik-web.example.com/share/kamar/B-16/image',
  });
  assert.equal(meta.title, 'Kamar B-16 (Non AC) | Kost Umik Susi');
  assert.equal(
    meta.description,
    'Rp600.000 per bulan. Tipe Non AC, rumah depan, tanpa AC. Fasilitas: Kasur, Lemari.',
  );
  assert.equal(meta.imageUrl, 'https://kost-umik-web.example.com/share/kamar/B-16/image');
  assert.equal(meta.imageWidth, 1200);
  assert.equal(meta.imageHeight, 630);
});

test('renderShareHtml melakukan escape HTML, menyertakan og:image, JSON-LD, dan mendukung noindex', () => {
  const html = renderShareHtml({
    siteName: 'Kost Umik Susi',
    title: 'Kamar <D-01> & "AC"',
    description: 'Rp1.000.000 per bulan.',
    imageUrl: 'https://kost-umik-web.example.com/share/kamar/D-01/image',
    imageType: 'image/jpeg',
    imageWidth: 1200,
    imageHeight: 630,
    canonicalUrl: 'https://kost-umik-web.example.com/kamar/D-01',
    jsonLd: { '@context': 'https://schema.org', '@type': ['Product', 'Room'], name: 'Kamar D-01 </script>' },
    jsonLdTestId: 'room-json-ld',
  });

  assert.match(html, /og:title" content="Kamar &lt;D-01&gt; &amp; &quot;AC&quot;"/);
  assert.match(html, /og:image" content="https:\/\/kost-umik-web\.example\.com\/share\/kamar\/D-01\/image"/);
  assert.match(html, /og:image:secure_url" content="https:\/\/kost-umik-web\.example\.com\/share\/kamar\/D-01\/image"/);
  assert.match(html, /og:image:width" content="1200"/);
  assert.match(html, /og:image:height" content="630"/);
  assert.match(html, /rel="image_src"/);
  assert.match(html, /twitter:card" content="summary_large_image"/);
  assert.match(html, /<script type="application\/ld\+json" data-testid="room-json-ld">/);
  assert.match(html, /\\u003c\/script\\u003e/);
  assert.doesNotMatch(html, /name="robots" content="noindex"/);

  const notFoundHtml = renderShareHtml({
    siteName: 'Kost Umik Susi',
    title: 'Kamar Tidak Ditemukan | Kost Umik Susi',
    description: 'Tidak ditemukan.',
    imageUrl: '',
    canonicalUrl: 'https://kostumiksusi.live/kamar/X-99',
    jsonLd: { '@type': 'Room' },
    noindex: true,
  });
  assert.match(notFoundHtml, /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(notFoundHtml, /rel="canonical"/);
  assert.doesNotMatch(notFoundHtml, /application\/ld\+json/);
});

test('buildCatalogShareMeta menghitung kamar tersedia dan tetap menyediakan og:image fallback saat tanpa foto', () => {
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

  const fallbackMeta = buildCatalogShareMeta(
    { name: 'Kost Umik Susi', address: 'Surabaya' },
    [],
    'https://kostumiksusi.live/',
    { imageUrlOverride: 'https://kostumiksusi.live/share/image' },
  );
  assert.equal(fallbackMeta.imageUrl, 'https://kostumiksusi.live/share/image');
  assert.equal(fallbackMeta.imageWidth, 1200);
  assert.equal(fallbackMeta.imageHeight, 630);
});
