// Perbandingan saluran promosi pada 2 periode resmi berurutan x 28 hari kalender WIB.
// Mengecualikan hari ini WIB dan tidak dipengaruhi saringan rumah/AC/periode keterisian.

import { parseIsoDate, wibToday } from './wibDate.js';
import { addWibDays, diffWibDays } from './indicators.js';
import { TRAFFIC_SOURCES, TRAFFIC_SOURCE_LABELS } from './trafficSource.js';

const PERIOD_DAYS = 28;
const TOTAL_REQUIRED_DAYS = PERIOD_DAYS * 2; // 56 hari resmi selesai

export const CHANNEL_SUGGESTION_TEXT = {
  checkPoster: 'Jika poster sudah dipasang, periksa letak poster dan coba pindai kode QR.',
  reviewListing: 'Periksa foto, kelengkapan informasi kamar, dan petunjuk untuk menghubungi pengelola.',
  shareLink: 'Pertimbangkan membagikan tautan lewat saluran serupa.',
};

export function evaluatePromotionChannelWindow(officialDataFrom, now = new Date()) {
  const today = wibToday(now);
  const raw =
    typeof officialDataFrom === 'string' && officialDataFrom.trim() !== ''
      ? officialDataFrom.trim()
      : null;

  if (!raw) {
    return { state: 'unset', today };
  }
  const parsed = parseIsoDate(raw);
  if (!parsed || parsed.iso > today) {
    return { state: 'unset', today };
  }

  const availableFrom = addWibDays(parsed.iso, TOTAL_REQUIRED_DAYS);
  if (today < availableFrom) {
    return {
      state: 'waiting',
      today,
      official_data_from: parsed.iso,
      available_from: availableFrom,
      days_remaining: diffWibDays(today, availableFrom),
    };
  }

  const latestEnd = addWibDays(today, -1);
  const latestStart = addWibDays(latestEnd, -(PERIOD_DAYS - 1));
  const previousEnd = addWibDays(latestStart, -1);
  const previousStart = addWibDays(previousEnd, -(PERIOD_DAYS - 1));

  return {
    state: 'ready',
    today,
    official_data_from: parsed.iso,
    available_from: availableFrom,
    previous: { start: previousStart, end: previousEnd, days: PERIOD_DAYS },
    latest: { start: latestStart, end: latestEnd, days: PERIOD_DAYS },
  };
}

function trendOf(diff) {
  if (diff > 0) return 'up';
  if (diff < 0) return 'down';
  return 'same';
}

export function pickChannelSuggestion(source, previous, latest) {
  if (source === 'poster' && latest.visits === 0) {
    return 'checkPoster';
  }
  if (previous.visits > 0 && latest.visits > 0 && latest.wa_clicks === 0) {
    return 'reviewListing';
  }
  if (
    source === 'tautan' &&
    previous.visits > 0 &&
    previous.wa_clicks > 0 &&
    latest.visits > 0 &&
    latest.wa_clicks > 0
  ) {
    return 'shareLink';
  }
  return null;
}

export function computePromotionChannelComparison({
  windowInfo,
  visitMetricRows = [],
  waClickDailyRows = [],
} = {}) {
  if (!windowInfo || windowInfo.state !== 'ready') {
    return {
      ...(windowInfo || { state: 'unset' }),
      channels: [],
    };
  }

  const { previous, latest } = windowInfo;

  const initBucket = () => ({
    visits: 0,
    wa_clicks: 0,
    days: new Set(),
  });

  const acc = {};
  for (const src of TRAFFIC_SOURCES) {
    acc[src] = { previous: initBucket(), latest: initBucket() };
  }

  const targetBucketFor = (day) => {
    if (day >= previous.start && day <= previous.end) return 'previous';
    if (day >= latest.start && day <= latest.end) return 'latest';
    return null;
  };

  for (const row of visitMetricRows) {
    const metric = String(row.metric || '');
    if (!metric.startsWith('visit_src_')) continue;
    const src = metric.slice('visit_src_'.length);
    if (!acc[src]) continue;
    const bucketKey = targetBucketFor(row.day_wib);
    if (!bucketKey) continue;
    const cnt = Number(row.count || 0);
    if (cnt > 0) {
      acc[src][bucketKey].visits += cnt;
      acc[src][bucketKey].days.add(row.day_wib);
    }
  }

  for (const row of waClickDailyRows) {
    const src = acc[row.source] ? row.source : 'langsung';
    const bucketKey = targetBucketFor(row.day_wib);
    if (!bucketKey) continue;
    const cnt = Number(row.clicks || 0);
    if (cnt > 0) {
      acc[src][bucketKey].wa_clicks += cnt;
      acc[src][bucketKey].days.add(row.day_wib);
    }
  }

  const channels = TRAFFIC_SOURCES.map((source) => {
    const prevRaw = acc[source].previous;
    const latRaw = acc[source].latest;

    const prevStats = {
      visits: prevRaw.visits,
      wa_clicks: prevRaw.wa_clicks,
      clicks_per_visit: prevRaw.visits > 0 ? prevRaw.wa_clicks / prevRaw.visits : null,
      recorded_days: prevRaw.days.size,
    };
    const latStats = {
      visits: latRaw.visits,
      wa_clicks: latRaw.wa_clicks,
      clicks_per_visit: latRaw.visits > 0 ? latRaw.wa_clicks / latRaw.visits : null,
      recorded_days: latRaw.days.size,
    };

    const visitsDiff = latStats.visits - prevStats.visits;
    const clicksDiff = latStats.wa_clicks - prevStats.wa_clicks;
    const suggestionKey = pickChannelSuggestion(source, prevStats, latStats);

    return {
      source,
      label: TRAFFIC_SOURCE_LABELS[source] || source,
      previous: prevStats,
      latest: latStats,
      visits_diff: visitsDiff,
      visits_trend: trendOf(visitsDiff),
      clicks_diff: clicksDiff,
      clicks_trend: trendOf(clicksDiff),
      suggestion_key: suggestionKey,
      suggestion_text: suggestionKey ? CHANNEL_SUGGESTION_TEXT[suggestionKey] : null,
    };
  });

  return {
    ...windowInfo,
    channels,
  };
}
