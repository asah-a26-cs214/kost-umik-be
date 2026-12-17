-- Seed 004: Tambah master fasilitas kamar "Kursi" (scope = 'room')
-- dan pasangkan ke kamar A-1..A-4 serta B-1..B-16 sesuai katalog web acuan.
--
-- CATATAN:
-- - Bersifat aditif, transaksional (BEGIN ... COMMIT), dan idempoten (ON CONFLICT DO NOTHING / DO UPDATE).
-- - Tidak menghapus atau mengubah fasilitas lain yang sudah terpasang pada kamar.
-- - Wajib dijalankan manual ke database produksi setelah persetujuan.

BEGIN;

INSERT INTO facilities (name, icon, scope)
VALUES ('Kursi', 'chair', 'room')
ON CONFLICT (name) DO UPDATE
  SET scope = 'room',
      icon = COALESCE(facilities.icon, EXCLUDED.icon);

INSERT INTO room_facilities (room_id, facility_id)
SELECT r.id, f.id
FROM rooms r
JOIN facilities f ON f.name = 'Kursi'
WHERE r.code IN (
  'A-1', 'A-2', 'A-3', 'A-4',
  'B-1', 'B-2', 'B-3', 'B-4', 'B-5', 'B-6', 'B-7', 'B-8',
  'B-9', 'B-10', 'B-11', 'B-12', 'B-13', 'B-14', 'B-15', 'B-16'
)
ON CONFLICT (room_id, facility_id) DO NOTHING;

INSERT INTO schema_migrations (version, kind, filename, notes)
VALUES (
  'seeds/004_facility_kursi_for_ab_rooms.sql',
  'seed',
  '004_facility_kursi_for_ab_rooms.sql',
  'Tambah fasilitas kamar Kursi (scope=room) dan pasangkan ke kamar A-1..A-4 dan B-1..B-16'
)
ON CONFLICT (version) DO NOTHING;

COMMIT;
