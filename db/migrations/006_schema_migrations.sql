-- Migrasi tambahan 006: Tabel catatan migrasi dan seed (schema_migrations)
-- Mencatat seluruh berkas migrasi (001-006) serta seed (001-003) yang sudah dijalankan ke produksi.
--
-- CATATAN:
-- - Bersifat aditif, transaksional (BEGIN ... COMMIT), dan idempoten (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- - Tidak mengubah atau menghapus data operasional apa pun.
-- - Wajib dijalankan manual ke database produksi setelah persetujuan sebelum memakai `npm run db:status`.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version    TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('migration', 'seed')),
  filename   TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations (version, kind, filename, notes)
VALUES
  ('migrations/001_group2_available_from_faq_profile.sql', 'migration', '001_group2_available_from_faq_profile.sql', 'Kolom available_from, profil kost, tabel faq_entries'),
  ('migrations/002_group3_summary_and_tracking.sql',       'migration', '002_group3_summary_and_tracking.sql',       'Event status kamar, metrik harian katalog, ringkasan'),
  ('migrations/003_maintenance_logs.sql',                  'migration', '003_maintenance_logs.sql',                  'Tabel maintenance_logs catatan perawatan'),
  ('migrations/004_chat_answers.sql',                      'migration', '004_chat_answers.sql',                      'Tabel chat_answers riwayat jawaban chatbot tersamar'),
  ('migrations/005_shared_facilities_scope.sql',           'migration', '005_shared_facilities_scope.sql',           'Kolom facilities.scope dan pengisian property_settings.shared_facilities'),
  ('migrations/006_schema_migrations.sql',                 'migration', '006_schema_migrations.sql',                 'Tabel schema_migrations pencatatan migrasi dan seed'),
  ('seeds/001_faq_from_ai_kb_draft.sql',                   'seed',      '001_faq_from_ai_kb_draft.sql',              'Seed awal 19 entri FAQ draf dari basis pengetahuan AI'),
  ('seeds/002_faq_sync_verified_reference.sql',            'seed',      '002_faq_sync_verified_reference.sql',       'Sinkronisasi FAQ terverifikasi dari web acuan'),
  ('seeds/003_room_photos_from_reference.sql',             'seed',      '003_room_photos_from_reference.sql',        'Seed 20 foto sampul kamar A-1..A-4 dan B-1..B-16')
ON CONFLICT (version) DO NOTHING;

COMMIT;
