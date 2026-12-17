-- Seed foto kamar A-1..A-4 dan B-1..B-16 dari web acuan (proyek GCP kost-umik-susi)
-- Sumber: koleksi Firestore `rooms` (hanya kamar terverifikasi) + bucket `kost-umik-susi-photos` (large.webp)
-- Tujuan: bucket `gs://kost-umik-photos-umik-susi-kel/rooms/<photoId>.webp`
--
-- CATATAN:
-- - Pastikan 20 objek WebP sudah disalin ke bucket tujuan sebelum menjalankan seed ini.
-- - Tidak menghapus baris `room_photos` yang sudah ada.
-- - Idempoten (aman dijalankan ulang tanpa menggandakan baris atau melanggar `one_cover_per_room`).
-- - Transaksional (BEGIN ... COMMIT) dan dijalankan manual setelah persetujuan.

BEGIN;

WITH ref_photos (room_code, storage_path, sort_order, is_cover) AS (
  VALUES
    ('A-1',  'rooms/0b850d1c-8d0f-4776-9b41-164b04c8f707.webp', 0, true),
    ('A-2',  'rooms/9d00a315-baf5-4cc6-a05f-2659aae51af3.webp', 0, true),
    ('A-3',  'rooms/0b862efd-ec62-444d-afa2-4060523f59d7.webp', 0, true),
    ('A-4',  'rooms/68f9ec32-364b-4a7d-9082-574761e50498.webp', 0, true),
    ('B-1',  'rooms/9e263433-77f1-4240-b863-a4f87f4612db.webp', 0, true),
    ('B-2',  'rooms/ece99896-1e32-457c-965c-4ce3869b78fc.webp', 0, true),
    ('B-3',  'rooms/d28007f4-11ad-4cb8-9f05-6792c04b684f.webp', 0, true),
    ('B-4',  'rooms/e2295d32-0a23-49ae-a2cc-5f3717539eba.webp', 0, true),
    ('B-5',  'rooms/b3d34b89-0850-4d10-99cd-db0b045976a1.webp', 0, true),
    ('B-6',  'rooms/465112a2-e4b4-46b9-bd72-84133cdb5894.webp', 0, true),
    ('B-7',  'rooms/7cd6480a-a424-4350-8d36-64385ac55a14.webp', 0, true),
    ('B-8',  'rooms/d45b8530-0a20-4cf4-b352-758a41e83f97.webp', 0, true),
    ('B-9',  'rooms/7d57886d-fd1f-4d47-b91b-53af29176236.webp', 0, true),
    ('B-10', 'rooms/a69f24ea-f4f5-4b4e-9641-7a8545df99a0.webp', 0, true),
    ('B-11', 'rooms/43a1e5f2-785d-4d4d-933a-fddd5a6a2149.webp', 0, true),
    ('B-12', 'rooms/c09f103b-049d-4736-bf55-ae9a37fef4bc.webp', 0, true),
    ('B-13', 'rooms/66ac4e22-45d3-4846-9eca-493b7dcb555a.webp', 0, true),
    ('B-14', 'rooms/b7198f81-2223-470c-975e-4bdc0154d414.webp', 0, true),
    ('B-15', 'rooms/8a824a7d-e770-4d41-b088-9c9e119e3b19.webp', 0, true),
    ('B-16', 'rooms/7ed58080-5588-43f6-82c3-0ebd0c58d7b3.webp', 0, true)
),
inserted AS (
  INSERT INTO room_photos (room_id, storage_path, sort_order, is_cover)
  SELECT
    r.id,
    src.storage_path,
    src.sort_order,
    src.is_cover AND NOT EXISTS (
      SELECT 1
      FROM room_photos existing_cover
      WHERE existing_cover.room_id = r.id
        AND existing_cover.is_cover = true
    ) AS is_cover
  FROM ref_photos src
  JOIN rooms r ON r.code = src.room_code
  WHERE NOT EXISTS (
    SELECT 1
    FROM room_photos rp
    WHERE rp.room_id = r.id
      AND rp.storage_path = src.storage_path
  )
  RETURNING room_id
)
UPDATE rooms
SET updated_at = now()
WHERE id IN (SELECT DISTINCT room_id FROM inserted);

COMMIT;
