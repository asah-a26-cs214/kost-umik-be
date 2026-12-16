-- Migrasi tambahan Kelompok 2:
-- 1) Kolom rooms.available_from (tanggal perkiraan kamar terisi kosong kembali)
-- 2) Indeks room_events untuk agregasi klik WhatsApp 30 hari (non-demo)
-- 3) Tabel faq_entries untuk halaman Biaya & Aturan + manajemen FAQ pengelola
-- 4) Kolom profil kost tambahan pada property_settings (gender, electricity_included, shared_facilities)
--
-- CATATAN: Berkas ini bersifat aditif dan idempoten. Jalankan manual ke database
-- sebelum deploy backend Kelompok 2 (jangan dijalankan otomatis oleh CI).

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS available_from DATE;

CREATE INDEX IF NOT EXISTS room_events_wa_click_30d_idx
  ON room_events (event_type, is_demo, created_at DESC);

CREATE TABLE IF NOT EXISTS faq_entries (
  id          SERIAL PRIMARY KEY,
  topic       TEXT NOT NULL CHECK (topic IN (
    'jenis_kost',
    'sekamar_berdua',
    'jam_malam',
    'tamu',
    'merokok',
    'hewan',
    'survei',
    'akses',
    'pembayaran',
    'jaminan',
    'fasilitas',
    'keamanan',
    'layanan',
    'listrik',
    'lainnya'
  )),
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified')),
  active      BOOLEAN NOT NULL DEFAULT true,
  source_note TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS faq_entries_public_idx
  ON faq_entries (active, status, topic, id);

ALTER TABLE property_settings
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IN ('putra', 'putri', 'campur')),
  ADD COLUMN IF NOT EXISTS electricity_included TEXT CHECK (electricity_included IN ('termasuk', 'tidak', 'tidak_diketahui')),
  ADD COLUMN IF NOT EXISTS shared_facilities TEXT[] NOT NULL DEFAULT '{}';
