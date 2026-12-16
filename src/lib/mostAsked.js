export const MOST_ASKED_METRIC = 'wa_click_30d';
export const MOST_ASKED_SOURCE_LABEL = 'Jumlah klik tombol WhatsApp di katalog ini';
export const MOST_ASKED_COUNT_LABEL = 'klik tombol WhatsApp';
export const MOST_ASKED_EMPTY_MESSAGE = 'Belum ada klik tombol WhatsApp pada periode ini.';
export const MOST_ASKED_TIE_RULE =
  'Nilai seri diberi peringkat sama dan diurutkan berdasarkan kode kamar.';

/**
 * Mengurutkan dan memberi peringkat kompetisi (nilai sama -> peringkat sama)
 * untuk daftar kamar berdasarkan jumlah klik tombol WhatsApp (bilangan bulat positif).
 */
export function rankMostAskedRows(rows = [], limit = 3) {
  const valid = rows
    .filter((row) => row && Number.isInteger(Number(row.clicks)) && Number(row.clicks) > 0)
    .map((row) => ({ ...row, clicks: Number(row.clicks) }))
    .sort((a, b) => b.clicks - a.clicks || String(a.code || '').localeCompare(String(b.code || '')));

  const sliced = valid.slice(0, limit);
  let lastClicks = null;
  let lastRank = 0;

  return sliced.map((item, idx) => {
    const position = idx + 1;
    const rank = lastClicks !== null && item.clicks === lastClicks ? lastRank : position;
    lastClicks = item.clicks;
    lastRank = rank;
    return { ...item, rank };
  });
}
