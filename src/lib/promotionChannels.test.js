import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePromotionChannelComparison,
  evaluatePromotionChannelWindow,
  pickChannelSuggestion,
} from './promotionChannels.js';

test('evaluatePromotionChannelWindow membedakan unset, waiting (<56 hari), dan ready (>=56 hari)', () => {
  const now = new Date('2026-12-16T05:00:00.000Z'); // today WIB = 2026-12-16

  assert.equal(evaluatePromotionChannelWindow(null, now).state, 'unset');
  assert.equal(evaluatePromotionChannelWindow('2026-12-20', now).state, 'unset');

  const waiting = evaluatePromotionChannelWindow('2026-11-10', now);
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.available_from, '2027-01-05');
  assert.ok(waiting.days_remaining > 0);

  const ready = evaluatePromotionChannelWindow('2026-10-01', now);
  assert.equal(ready.state, 'ready');
  assert.equal(ready.latest.start, '2026-11-18');
  assert.equal(ready.latest.end, '2026-12-15');
  assert.equal(ready.previous.start, '2026-10-21');
  assert.equal(ready.previous.end, '2026-11-17');
});

test('computePromotionChannelComparison menghitung 4 saluran 2x28 hari dan saran bersyarat', () => {
  const now = new Date('2026-12-16T05:00:00.000Z');
  const win = evaluatePromotionChannelWindow('2026-10-01', now);

  const res = computePromotionChannelComparison({
    windowInfo: win,
    visitMetricRows: [
      { day_wib: '2026-10-25', metric: 'visit_src_bagikan', count: 10 },
      { day_wib: '2026-11-25', metric: 'visit_src_bagikan', count: 15 },
      { day_wib: '2026-10-26', metric: 'visit_src_tautan', count: 8 },
      { day_wib: '2026-11-26', metric: 'visit_src_tautan', count: 12 },
    ],
    waClickDailyRows: [
      { day_wib: '2026-10-26', source: 'tautan', clicks: 2 },
      { day_wib: '2026-11-26', source: 'tautan', clicks: 4 },
    ],
  });

  assert.equal(res.state, 'ready');
  assert.equal(res.channels.length, 4);

  const poster = res.channels.find((c) => c.source === 'poster');
  assert.equal(poster.suggestion_key, 'checkPoster');
  assert.equal(poster.latest.clicks_per_visit, null);

  const bagikan = res.channels.find((c) => c.source === 'bagikan');
  assert.equal(bagikan.visits_diff, 5);
  assert.equal(bagikan.visits_trend, 'up');
  assert.equal(bagikan.suggestion_key, 'reviewListing');

  const tautan = res.channels.find((c) => c.source === 'tautan');
  assert.equal(tautan.suggestion_key, 'shareLink');
  assert.equal(pickChannelSuggestion('langsung', { visits: 0, wa_clicks: 0 }, { visits: 0, wa_clicks: 0 }), null);
});
