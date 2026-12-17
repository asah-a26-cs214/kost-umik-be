-- Migrasi tambahan 005: Pemisahan fasilitas bersama dari fasilitas kamar
-- 1) Menambahkan kolom facilities.scope ('room' | 'shared') tanpa menghapus data lama.
-- 2) Menandai fasilitas bersama yang sudah ada menjadi scope = 'shared'.
-- 3) Mengisi property_settings.shared_facilities (hanya bila masih kosong) dari fasilitas
--    bersama pada kamar aktif terverifikasi (kecuali 'Listrik' yang sudah tercatat di electricity_included).
--
-- CATATAN: Berkas ini bersifat aditif, idempoten, dan TIDAK menghapus baris di facilities maupun room_facilities.
-- Wajib dijalankan manual ke database produksi SEBELUM merge PR backend yang memakai kolom facilities.scope.
-- Kolom property_settings.shared_facilities bertipe TEXT[] (migrasi 001).

BEGIN;

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'room'
    CHECK (scope IN ('room', 'shared'));

UPDATE facilities
SET scope = 'shared'
WHERE LOWER(TRIM(name)) IN (
  'dapur bersama',
  'dapur',
  'listrik',
  'parkir motor',
  'parkir mobil',
  'parkir',
  'wifi',
  'wi-fi',
  'wi-fi bersama',
  'wifi bersama',
  'cctv',
  'kunci gerbang',
  'kunci gerbang untuk penghuni',
  'ruang jemur',
  'jemuran',
  'ruang tamu bersama',
  'dispenser bersama',
  'ruang cuci',
  'tv bersama',
  'kulkas bersama'
);

UPDATE property_settings
SET shared_facilities = COALESCE(
      (
        SELECT ARRAY_AGG(DISTINCT f.name ORDER BY f.name)
        FROM room_facilities rf
        JOIN rooms r ON r.id = rf.room_id
        JOIN facilities f ON f.id = rf.facility_id
        WHERE r.is_active = true
          AND r.verification_status = 'verified'
          AND f.scope = 'shared'
          AND LOWER(TRIM(f.name)) <> 'listrik'
      ),
      ARRAY['Dapur bersama', 'Parkir motor', 'WiFi']::text[]
    ),
    updated_at = now()
WHERE id = 1
  AND COALESCE(cardinality(shared_facilities), 0) = 0;

COMMIT;
