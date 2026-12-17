import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSitemapEntries, escapeXml, renderSitemapXml } from './sitemap.js';

describe('sitemap builder', () => {
  it('includes home, /biaya-dan-aturan when FAQ exists, and active verified rooms only', () => {
    const entries = buildSitemapEntries({
      baseUrl: 'https://kostumiksusi.live/',
      hasFaq: true,
      rooms: [
        { code: 'A-1', updated_at: '2026-12-17T03:00:00.000Z', is_active: true, verification_status: 'verified', data_source: 'real' },
        { code: 'B-1', updated_at: '2026-12-16T10:30:00.000Z' },
        { code: 'NONAKTIF-1', updated_at: '2026-12-16T10:30:00.000Z', is_active: false, verification_status: 'verified' },
        { code: 'DRAFT-1', updated_at: '2026-12-16T10:30:00.000Z', is_active: true, verification_status: 'draft' },
        { code: 'SIM-1', updated_at: '2026-12-16T10:30:00.000Z', is_active: true, verification_status: 'verified', data_source: 'simulated' },
      ],
    });

    assert.deepEqual(entries, [
      { loc: 'https://kostumiksusi.live/' },
      { loc: 'https://kostumiksusi.live/biaya-dan-aturan' },
      { loc: 'https://kostumiksusi.live/kamar/A-1', lastmod: '2026-12-17T03:00:00.000Z' },
      { loc: 'https://kostumiksusi.live/kamar/B-1', lastmod: '2026-12-16T10:30:00.000Z' },
    ]);
  });

  it('omits /biaya-dan-aturan when hasFaq is false or null and handles partial failure cleanly', () => {
    const entries = buildSitemapEntries({
      baseUrl: 'https://kostumiksusi.live',
      hasFaq: null,
      rooms: null,
    });

    assert.deepEqual(entries, [{ loc: 'https://kostumiksusi.live/' }]);
  });

  it('deduplicates room codes case-insensitively and ignores invalid dates', () => {
    const entries = buildSitemapEntries({
      baseUrl: 'https://kostumiksusi.live',
      hasFaq: false,
      rooms: [
        { code: 'A-1', updated_at: 'not-a-date' },
        { code: 'a-1', updated_at: '2026-12-17T03:00:00.000Z' },
      ],
    });

    assert.deepEqual(entries, [
      { loc: 'https://kostumiksusi.live/' },
      { loc: 'https://kostumiksusi.live/kamar/A-1' },
    ]);
  });

  it('renders valid XML with proper escaping and never emits admin URLs', () => {
    assert.equal(escapeXml('a&b<c>"d\''), 'a&amp;b&lt;c&gt;&quot;d&apos;');

    const xml = renderSitemapXml([
      { loc: 'https://kostumiksusi.live/' },
      { loc: 'https://kostumiksusi.live/biaya-dan-aturan' },
      { loc: 'https://kostumiksusi.live/kamar/A-1', lastmod: '2026-12-17T03:00:00.000Z' },
    ]);

    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.match(xml, /<loc>https:\/\/kostumiksusi\.live\/<\/loc>/);
    assert.match(xml, /<loc>https:\/\/kostumiksusi\.live\/biaya-dan-aturan<\/loc>/);
    assert.match(
      xml,
      /<loc>https:\/\/kostumiksusi\.live\/kamar\/A-1<\/loc><lastmod>2026-12-17T03:00:00\.000Z<\/lastmod>/,
    );
    assert.doesNotMatch(xml, /\/admin/);
  });
});
