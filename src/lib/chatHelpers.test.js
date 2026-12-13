import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProductionReply, resolveAiRouteMeta } from './chatHelpers.js';

test('cleanProductionReply removes Sumber footer, [S1] citations, and internal notes', () => {
  const raw =
    'Tidak ada jam malam di Kost Umik Susi [S1]. Setiap penghuni memegang kunci gerbang [S2, S3].\n\nCatatan: jawaban Gemini diganti karena tidak lolos pemeriksaan fakta.\n\nSumber: [S1] Apakah ada jam malam?; [S2] Aturan gerbang';
  const cleaned = cleanProductionReply(raw);
  assert.equal(
    cleaned,
    'Tidak ada jam malam di Kost Umik Susi. Setiap penghuni memegang kunci gerbang.',
  );
});

test('resolveAiRouteMeta hides WhatsApp fallback when AI or KB successfully answers', () => {
  const okGemini = resolveAiRouteMeta({
    reply: 'Tidak ada jam malam di Kost Umik Susi.',
    intent: 'tanya_aturan',
    fallback: false,
    sources: [{ doc_id: 'static_faq:kb-faq-03', type: 'static_faq' }],
  });
  assert.equal(okGemini.sourceType, 'static_kb');
  assert.equal(okGemini.shouldShowWhatsapp, false);

  const okStaticFallback = resolveAiRouteMeta({
    reply: 'Tamu laki-laki diperbolehkan masuk kamar.',
    intent: 'tanya_aturan',
    fallback: true,
    sources: [{ doc_id: 'static_faq:kb-faq-04', type: 'static_faq' }],
  });
  assert.equal(okStaticFallback.sourceType, 'static_kb');
  assert.equal(okStaticFallback.shouldShowWhatsapp, false);
});

test('resolveAiRouteMeta shows WhatsApp fallback when AI is troubled or unable to answer', () => {
  const unavailable = resolveAiRouteMeta({
    reply:
      'Maaf, informasi tersebut belum tersedia pada basis pengetahuan Kost Umik Susi saat ini.',
    intent: 'tanya_aturan',
    fallback: true,
    sources: [{ doc_id: 'static_profile:kost_umik_susi', type: 'static_profile' }],
  });
  assert.equal(unavailable.sourceType, 'fallback');
  assert.equal(unavailable.shouldShowWhatsapp, true);

  const dynamicUnavailable = resolveAiRouteMeta({
    reply: 'Saat ini informasi ketersediaan kamar real-time belum terhubung langsung ke database pengelola.',
    intent: 'tanya_ketersediaan',
    fallback: true,
    sources: [{ doc_id: 'static_profile:kost_umik_susi', type: 'static_profile' }],
  });
  assert.equal(dynamicUnavailable.sourceType, 'fallback');
  assert.equal(dynamicUnavailable.shouldShowWhatsapp, true);
});
