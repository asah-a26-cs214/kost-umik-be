-- Migrasi 003: Tabel catatan perawatan kamar & area bersama (tanpa data pribadi penghuni & tanpa biaya).
-- WAJIB dijalankan ke database terlebih dahulu sebelum merge PR backend kost-umik-be yang membutuhkannya.

BEGIN;

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id           SERIAL PRIMARY KEY,
  location     TEXT NOT NULL,
  category     TEXT NOT NULL CHECK (
                 category IN ('electricity', 'water', 'bathroom', 'furniture', 'door_lock', 'internet', 'other')
               ),
  note         TEXT NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 200),
  reported_day DATE NOT NULL,
  status       TEXT NOT NULL DEFAULT 'reported' CHECK (status IN ('reported', 'in_progress', 'done')),
  done_day     DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_logs_done_day_chk CHECK (
    (status = 'done' AND done_day IS NOT NULL AND done_day >= reported_day)
    OR (status <> 'done' AND done_day IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_maintenance_logs_status_day
  ON maintenance_logs (status, reported_day DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_maintenance_logs_location_day
  ON maintenance_logs (location, reported_day DESC);

COMMIT;
