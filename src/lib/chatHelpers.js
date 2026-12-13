const UNABLE_OR_TROUBLE_PATTERNS = [
  /informasi ketersediaan kamar real-time belum terhubung/i,
  /belum terhubung penuh pada tahap ini/i,
  /belum terhubung langsung ke database/i,
  /informasi tersebut belum tersedia pada basis pengetahuan/i,
  /asisten sedang tidak tersedia/i,
];

/**
 * Membersihkan teks balasan chatbot untuk produksi:
 * - Menghapus blok "Sumber: ..." di akhir balasan
 * - Menghapus sitasi internal [S1], [S2], dst.
 * - Menghapus catatan debug internal ("Catatan: jawaban Gemini diganti...")
 */
export function cleanProductionReply(reply) {
  let text = String(reply || '').replace(/\r\n/g, '\n');

  // Hapus blok trailing "Sumber: ..." beserta isinya
  text = text.replace(/\n{1,2}Sumber:\s*[^\n]*(?:\n[^\n]*)*$/i, '');

  // Hapus catatan debug internal jika Gemini diganti post-check
  text = text.replace(/\n{1,2}Catatan:\s*jawaban Gemini diganti[^\n]*/gi, '');

  // Hapus sitasi inline seperti [S1], [S2], [S1, S2]
  text = text.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/gi, '');

  // Rapikan spasi sebelum tanda baca yang tersisa setelah penghapusan sitasi
  text = text.replace(/[ \t]+([.,;:!?])/g, '$1');
  text = text.replace(/[ \t]{2,}/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

export function isAiUnableOrTroubleReply(reply) {
  const clean = String(reply || '');
  return UNABLE_OR_TROUBLE_PATTERNS.some((re) => re.test(clean));
}

export function hasKbSource(sources) {
  if (!Array.isArray(sources)) return false;
  return sources.some((s) =>
    ['static_faq', 'static_profile', 'market_insight', 'faq', 'policy'].includes(String(s?.type || '')),
  );
}

/**
 * Menentukan apakah respons AI termasuk mode fallback akibat AI mati/trouble
 * atau tidak mampu menjawab (sehingga tombol Hubungi Pengelola perlu ditampilkan).
 */
export function resolveAiRouteMeta(aiResult) {
  const reply = String(aiResult?.reply || '');
  const intent = String(aiResult?.intent || 'rag');
  const unableReply = isAiUnableOrTroubleReply(reply);
  const standardRoute =
    !unableReply &&
    (!aiResult?.fallback ||
      hasKbSource(aiResult?.sources) ||
      ['sapaan_umum', 'di_luar_konteks', 'keluhan'].includes(intent));

  const isFallbackTrouble = !standardRoute;
  return {
    sourceType: isFallbackTrouble ? 'fallback' : 'static_kb',
    fallback: isFallbackTrouble,
    shouldShowWhatsapp: isFallbackTrouble,
  };
}
