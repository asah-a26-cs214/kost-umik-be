-- Migrasi tambahan Kelompok 3:
-- 1) Kolom property_settings.official_data_from (tanggal mulai data resmi operasional)
-- 2) Tabel room_status_events (riwayat perubahan status/verifikasi/aktif kamar oleh admin)
-- 3) Kolom room_events.source + tabel catalog_daily_metrics (rekap harian sumber kunjungan, halaman, saringan; nol PII)
-- 4) Tabel chat_events (metadata anonim respons chatbot; nol teks pertanyaan pengunjung)
--
-- CATATAN: Berkas ini bersifat aditif dan idempoten. Jalankan manual ke Cloud SQL
-- sebelum merge/deploy backend Kelompok 3 (jangan dijalankan otomatis oleh CI).

ALTER TABLE property_settings
  ADD COLUMN IF NOT EXISTS official_data_from DATE;

CREATE TABLE IF NOT EXISTS room_status_events (
  id         BIGSERIAL PRIMARY KEY,
  room_id    INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  room_code  TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('created', 'status', 'verified', 'active')),
  from_value TEXT,
  to_value   TEXT NOT NULL,
  is_demo    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS room_status_events_room_time_idx
  ON room_status_events (room_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS room_status_events_time_idx
  ON room_status_events (created_at ASC, id ASC);

ALTER TABLE room_events
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'langsung'
    CHECK (source IN ('poster', 'bagikan', 'tautan', 'langsung'));

CREATE INDEX IF NOT EXISTS room_events_type_time_source_idx
  ON room_events (event_type, is_demo, created_at DESC, source);

CREATE TABLE IF NOT EXISTS catalog_daily_metrics (
  day_wib DATE NOT NULL,
  metric  TEXT NOT NULL CHECK (metric IN (
    'visit_poster', 'visit_bagikan', 'visit_tautan', 'visit_langsung',
    'page_katalog', 'page_kamar', 'page_biaya_dan_aturan',
    'filter_ac', 'filter_kmd', 'filter_rumah', 'filter_tersedia'
  )),
  count   INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day_wib, metric)
);

CREATE TABLE IF NOT EXISTS chat_events (
  id                  BIGSERIAL PRIMARY KEY,
  day_wib             DATE NOT NULL,
  intent              TEXT,
  source_type         TEXT NOT NULL CHECK (source_type IN ('dynamic_db', 'static_kb', 'hybrid', 'fallback')),
  is_fallback         BOOLEAN NOT NULL DEFAULT false,
  matched_rooms_count INTEGER NOT NULL DEFAULT 0 CHECK (matched_rooms_count >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_events_day_idx
  ON chat_events (day_wib DESC, id DESC);
