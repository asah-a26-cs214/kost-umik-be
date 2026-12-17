import test from 'node:test';
import assert from 'node:assert/strict';
import { homeJsonLd, roomJsonLd, serializeJsonLd } from './jsonLd.js';

test('serializeJsonLd meng-escape <, >, &, U+2028, dan U+2029 tetapi tetap valid JSON', () => {
  const input = {
    name: 'Kamar </script> & <b>uji</b>',
    sep: `baris1\u2028baris2\u2029akhir`,
  };
  const serialized = serializeJsonLd(input);

  assert.doesNotMatch(serialized, /<|>|&|\u2028|\u2029/);
  assert.match(serialized, /\\u003c\/script\\u003e/);
  assert.match(serialized, /\\u0026/);
  assert.match(serialized, /\\u2028/);
  assert.match(serialized, /\\u2029/);
  assert.deepEqual(JSON.parse(serialized), input);
});

test('homeJsonLd menghasilkan LodgingBusiness allow-listed tanpa telepon, koordinat, atau link peta', () => {
  const data = homeJsonLd({
    baseUrl: 'https://kostumiksusi.live/',
    name: 'Kost Umik Susi',
    address: 'Jl. Medokan Asri Timur IV No.28, Surabaya',
    city: 'Surabaya',
  });

  assert.deepEqual(data, {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    name: 'Kost Umik Susi',
    url: 'https://kostumiksusi.live/',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Jl. Medokan Asri Timur IV No.28, Surabaya',
      addressLocality: 'Surabaya',
      addressCountry: 'ID',
    },
  });
  assert.equal('telephone' in data, false);
  assert.equal('geo' in data, false);
  assert.equal('hasMap' in data, false);
});

test('roomJsonLd menyusun Product/Room lengkap untuk kamar occupied dengan available_from', () => {
  const data = roomJsonLd(
    {
      code: 'A-1',
      room_type: 'AC',
      price_monthly: 1000000,
      size_m2: 9,
      status: 'occupied',
      available_from: '2027-02-01',
      photos: [
        { id: 1, url: 'https://storage.googleapis.com/bucket/rooms/other.webp', is_cover: false },
        { id: 2, url: 'https://storage.googleapis.com/bucket/rooms/cover.webp', is_cover: true },
      ],
    },
    'https://kostumiksusi.live',
  );

  assert.deepEqual(data, {
    '@context': 'https://schema.org',
    '@type': ['Product', 'Room'],
    name: 'Kamar A-1 · AC',
    url: 'https://kostumiksusi.live/kamar/A-1',
    image: 'https://storage.googleapis.com/bucket/rooms/cover.webp',
    floorSize: {
      '@type': 'QuantitativeValue',
      value: 9,
      unitCode: 'MTK',
    },
    offers: {
      '@type': 'Offer',
      url: 'https://kostumiksusi.live/kamar/A-1',
      priceCurrency: 'IDR',
      price: 1000000,
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: 1000000,
        priceCurrency: 'IDR',
        unitCode: 'MON',
        referenceQuantity: {
          '@type': 'QuantitativeValue',
          value: 1,
          unitCode: 'MON',
        },
      },
      availability: 'https://schema.org/OutOfStock',
      availabilityStarts: '2027-02-01',
    },
  });
});

test('roomJsonLd memakai InStock untuk available dan menyembunyikan availability untuk unconfirmed', () => {
  const availableRoom = roomJsonLd(
    {
      code: 'B-16',
      room_type: 'Non AC',
      price_monthly: 600000,
      size_m2: 6,
      status: 'available',
      available_from: '2027-02-01',
      photos: [],
    },
    'https://kostumiksusi.live',
  );
  assert.equal(availableRoom.offers.availability, 'https://schema.org/InStock');
  assert.equal('availabilityStarts' in availableRoom.offers, false);
  assert.equal('image' in availableRoom, false);

  const unconfirmedRoom = roomJsonLd(
    {
      code: 'B-2',
      room_type: 'Non AC',
      price_monthly: null,
      size_m2: null,
      status: 'unconfirmed',
      available_from: '2027-02-01',
      photos: [],
    },
    'https://kostumiksusi.live',
  );
  assert.equal('availability' in unconfirmedRoom.offers, false);
  assert.equal('availabilityStarts' in unconfirmedRoom.offers, false);
  assert.equal('price' in unconfirmedRoom.offers, false);
  assert.equal('floorSize' in unconfirmedRoom, false);
});
