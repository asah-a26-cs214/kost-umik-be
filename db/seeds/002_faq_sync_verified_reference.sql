-- Sinkronisasi FAQ Biaya & Aturan dengan FAQ terverifikasi web acuan (17 Des 2026)
-- Sumber: https://kost-web-748562195903.asia-southeast2.run.app/biaya-dan-aturan (19 entri terverifikasi, 15 topik)
--
-- CATATAN:
-- - Memperbarui 18 baris draf dari seed 001 yang berpadanan dan menyetel status = 'verified', active = true.
-- - Menambahkan 1 entri baru ('Bagaimana pembayaran bila masuk di tengah bulan?') dengan status = 'verified', active = true.
-- - Tidak menghapus baris apa pun (baris draf tambahan di luar web acuan, mis. parkir mobil, tetap dipertahankan sebagai 'draft').
-- - Idempoten (aman dijalankan ulang tanpa menggandakan baris) dan atomik (BEGIN ... COMMIT).
-- - Jalankan manual ke database setelah persetujuan (tidak dijalankan otomatis oleh CI).

BEGIN;

WITH ref_rows (topic, legacy_question, question, answer) AS (
  VALUES
    (
      'jenis_kost',
      'Kost Umik Susi untuk putra, putri, atau campur?',
      'Kost ini untuk putra atau putri?',
      'Kost Umik Susi adalah kost putra.'
    ),
    (
      'sekamar_berdua',
      'Apakah boleh tinggal sekamar berdua?',
      'Boleh tinggal sekamar berdua?',
      'Boleh, tanpa syarat khusus. Kasur tambahan diberikan bila stok tersedia; bila tidak, satu kasur dipakai berdua.'
    ),
    (
      'jam_malam',
      'Apakah ada jam malam di Kost Umik Susi?',
      'Apakah ada jam malam?',
      'Tidak ada jam malam. Setiap penghuni mendapat kunci gerbang.'
    ),
    (
      'tamu',
      'Apakah tamu boleh masuk kamar?',
      'Apakah tamu boleh masuk kamar?',
      'Tamu laki-laki boleh masuk kamar. Tamu perempuan tidak diperbolehkan masuk kamar.'
    ),
    (
      'merokok',
      'Apakah penghuni boleh merokok?',
      'Apakah boleh merokok?',
      'Boleh, termasuk di dalam kamar, asalkan puntung rokok dibuang dengan benar.'
    ),
    (
      'hewan',
      'Apakah boleh membawa hewan peliharaan?',
      'Boleh membawa hewan peliharaan?',
      'Boleh, kecuali anjing.'
    ),
    (
      'survei',
      'Kapan bisa melakukan survei kamar?',
      'Kapan bisa survei kamar?',
      'Survei kamar biasanya antara pukul 08.00–12.00, menyesuaikan waktu pengelola. Hubungi pengelola lewat WhatsApp untuk mengatur waktunya.'
    ),
    (
      'akses',
      'Apakah jalan menuju kost bisa dilewati mobil?',
      'Apakah jalan ke kost bisa dilewati mobil?',
      'Bisa, jalan menuju kost bisa dilewati mobil.'
    ),
    (
      'pembayaran',
      'Apakah ada DP atau deposit (uang jaminan)?',
      'Apakah ada DP atau deposit (uang jaminan)?',
      'Tidak ada DP maupun deposit/uang jaminan.'
    ),
    (
      'pembayaran',
      'Apakah harga sewa bisa dinego atau didiskon?',
      'Apakah harga bisa dinego atau didiskon?',
      'Harga tidak bisa dinegosiasikan.'
    ),
    (
      'pembayaran',
      NULL,
      'Bagaimana pembayaran bila masuk di tengah bulan?',
      'Masuk sebelum tanggal 15 membayar penuh; masuk tanggal 15 dihitung setengah bulan.'
    ),
    (
      'jaminan',
      'Apakah perlu menyerahkan kartu identitas sebagai jaminan?',
      'Apakah perlu menyerahkan KTP sebagai jaminan?',
      'Saat ini tidak diminta jaminan KTP.'
    ),
    (
      'fasilitas',
      'Apakah tersedia galon air minum bersama?',
      'Apakah ada galon air minum bersama?',
      'Tidak ada galon air minum bersama.'
    ),
    (
      'fasilitas',
      'Apakah Wi-Fi tersedia untuk semua kamar?',
      'Apakah ada Wi-Fi?',
      'Ada, Wi-Fi tersedia untuk semua kamar.'
    ),
    (
      'keamanan',
      'Bagaimana keamanan di Kost Umik Susi?',
      'Bagaimana keamanannya?',
      'Tersedia CCTV dan pagar, dan setiap penghuni memegang kunci gerbang.'
    ),
    (
      'layanan',
      'Apakah pengelola tinggal di lokasi kost?',
      'Apakah pengelola tinggal di lokasi?',
      'Tidak. Pengelola bisa dihubungi lewat WhatsApp dan membalas di luar jam tengah malam.'
    ),
    (
      'layanan',
      'Bagaimana prosedur jika ada kerusakan di kamar atau area bersama?',
      'Bagaimana jika ada kerusakan?',
      'Laporkan lewat WhatsApp. Lampu di dalam kamar menjadi tanggungan penghuni, sedangkan lampu lorong dan area bersama ditanggung pengelola.'
    ),
    (
      'listrik',
      'Apakah listrik sudah termasuk harga sewa kamar?',
      'Apakah listrik sudah termasuk harga?',
      'Ya termasuk, tapi jika membawa setrika atau alat listrik watt tinggi dikenai biaya tambahan.'
    ),
    (
      'lainnya',
      'Apakah bisa booking kamar secara online?',
      'Apakah bisa booking online?',
      'Belum ada booking online. Silakan hubungi pengelola lewat WhatsApp.'
    )
),
updated AS (
  UPDATE faq_entries e
  SET
    question    = r.question,
    answer      = r.answer,
    status      = 'verified',
    active      = true,
    source_note = 'Disalin dari FAQ terverifikasi web acuan, 17 Des 2026',
    updated_at  = now()
  FROM ref_rows r
  WHERE e.topic = r.topic
    AND (
      lower(trim(regexp_replace(e.question, '\s+', ' ', 'g')))
        = lower(trim(regexp_replace(r.question, '\s+', ' ', 'g')))
      OR (
        r.legacy_question IS NOT NULL
        AND lower(trim(regexp_replace(e.question, '\s+', ' ', 'g')))
          = lower(trim(regexp_replace(r.legacy_question, '\s+', ' ', 'g')))
      )
    )
  RETURNING e.topic, e.question
)
INSERT INTO faq_entries (topic, question, answer, status, active, source_note, updated_at)
SELECT
  r.topic,
  r.question,
  r.answer,
  'verified',
  true,
  'Disalin dari FAQ terverifikasi web acuan, 17 Des 2026',
  now()
FROM ref_rows r
WHERE NOT EXISTS (
  SELECT 1
  FROM updated u
  WHERE u.topic = r.topic
    AND lower(trim(regexp_replace(u.question, '\s+', ' ', 'g')))
      = lower(trim(regexp_replace(r.question, '\s+', ' ', 'g')))
)
AND NOT EXISTS (
  SELECT 1
  FROM faq_entries e
  WHERE e.topic = r.topic
    AND lower(trim(regexp_replace(e.question, '\s+', ' ', 'g')))
      = lower(trim(regexp_replace(r.question, '\s+', ' ', 'g')))
);

COMMIT;
