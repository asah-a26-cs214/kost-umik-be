import test from 'node:test';
import assert from 'node:assert/strict';
import { rankMostAskedRows } from './mostAsked.js';

test('rankMostAskedRows assigns competition ranks on ties and sorts by code', () => {
  const ranked = rankMostAskedRows(
    [
      { id: 3, code: 'C-03', clicks: 5 },
      { id: 1, code: 'A-01', clicks: 5 },
      { id: 2, code: 'B-02', clicks: 2 },
      { id: 4, code: 'D-01', clicks: 1 },
    ],
    3,
  );
  assert.equal(ranked.length, 3);
  assert.deepEqual(
    ranked.map((r) => ({ code: r.code, rank: r.rank, clicks: r.clicks })),
    [
      { code: 'A-01', rank: 1, clicks: 5 },
      { code: 'C-03', rank: 1, clicks: 5 },
      { code: 'B-02', rank: 3, clicks: 2 },
    ],
  );
});

test('rankMostAskedRows ignores non-positive click counts', () => {
  const ranked = rankMostAskedRows([
    { id: 1, code: 'A-01', clicks: 0 },
    { id: 2, code: 'A-02', clicks: -3 },
  ]);
  assert.deepEqual(ranked, []);
});
