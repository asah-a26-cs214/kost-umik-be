-- Migrasi 004: Tabel riwayat jawaban chatbot tersamar (retensi otomatis 90 hari).
-- Hanya menyimpan teks jawaban tersamar + metadata respons (intent, source_type, is_fallback, confidence, day_wib, created_at).
-- TIDAK menyimpan pertanyaan pengunjung, riwayat percakapan, session/visitor ID, IP, atau user agent.
-- WAJIB dijalankan ke database terlebih dahulu sebelum merge PR backend kost-umik-be yang membutuhkannya.

BEGIN;

CREATE TABLE IF NOT EXISTS chat_answers (
  id          BIGSERIAL PRIMARY KEY,
  answer_text TEXT NOT NULL CHECK (char_length(answer_text) BETWEEN 1 AND 2000),
  intent      TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('dynamic_db', 'static_kb', 'hybrid', 'fallback')),
  is_fallback BOOLEAN NOT NULL DEFAULT false,
  confidence  REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  day_wib     DATE NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_answers_created_at
  ON chat_answers (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_chat_answers_day_wib
  ON chat_answers (day_wib DESC, id DESC);

COMMIT;
