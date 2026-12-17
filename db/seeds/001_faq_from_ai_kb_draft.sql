-- Seed awal draf FAQ Biaya & Aturan dari basis pengetahuan chatbot Andi
-- Sumber: kost-umik-susi-ai/data/knowledge/static_faq.json (updated_at: 2026-12-08)
-- Cakupan: 19 entri (kb-faq-01 s.d. kb-faq-18 mengisi seluruh 15 topik baku + kb-faq-22 parkir -> fasilitas)
--
-- CATATAN:
-- - Seluruh baris dimasukkan dengan status = 'draft' dan active = true (BUKAN 'verified').
--   Pengelola meninjau dan memverifikasi tiap entri melalui /admin/faq agar tampil di publik.
-- - Berkas ini bersifat aditif dan idempoten (WHERE NOT EXISTS pada pasangan topik + pertanyaan ternormalisasi);
--   tidak menghapus atau menimpa entri FAQ yang sudah ada.
-- - Jalankan manual ke database setelah persetujuan (tidak dijalankan otomatis oleh CI).

BEGIN;

WITH seed_rows (topic, question, answer, status, active, source_note) AS (
  VALUES
    (
      'jenis_kost',
      'Kost Umik Susi untuk putra, putri, atau campur?',
      'Kost Umik Susi adalah kost khusus putra.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-01, 2026-12-08)'
    ),
    (
      'sekamar_berdua',
      'Apakah boleh tinggal sekamar berdua?',
      'Boleh tinggal sekamar berdua tanpa syarat khusus. Kasur tambahan diberikan bila stok tersedia; bila tidak tersedia, satu kasur dipakai berdua.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-02, 2026-12-08)'
    ),
    (
      'jam_malam',
      'Apakah ada jam malam di Kost Umik Susi?',
      'Tidak ada jam malam. Setiap penghuni mendapatkan kunci gerbang sendiri.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-03, 2026-12-08)'
    ),
    (
      'tamu',
      'Apakah tamu boleh masuk kamar?',
      'Tamu laki-laki diperbolehkan masuk kamar, sedangkan tamu perempuan tidak diperbolehkan masuk kamar.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-04, 2026-12-08)'
    ),
    (
      'merokok',
      'Apakah penghuni boleh merokok?',
      'Boleh merokok, termasuk di dalam kamar, asalkan puntung rokok dibuang dengan benar.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-05, 2026-12-08)'
    ),
    (
      'hewan',
      'Apakah boleh membawa hewan peliharaan?',
      'Boleh membawa hewan peliharaan, kecuali anjing.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-06, 2026-12-08)'
    ),
    (
      'survei',
      'Kapan bisa melakukan survei kamar?',
      'Survei kamar biasanya dapat dilakukan antara pukul 08.00 hingga 12.00 menyesuaikan jadwal pengelola. Silakan hubungi pengelola lewat WhatsApp untuk mengatur waktu survei.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-07, 2026-12-08)'
    ),
    (
      'akses',
      'Apakah jalan menuju kost bisa dilewati mobil?',
      'Bisa, jalan menuju Kost Umik Susi dapat dilewati mobil.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-08, 2026-12-08)'
    ),
    (
      'pembayaran',
      'Apakah ada DP atau deposit (uang jaminan)?',
      'Tidak ada uang muka (DP).',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-09, 2026-12-08; koreksi wawancara: tanpa klaim deposit)'
    ),
    (
      'pembayaran',
      'Apakah harga sewa bisa dinego atau didiskon?',
      'Harga sewa tidak bisa dinegosiasikan atau didiskon.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-10, 2026-12-08)'
    ),
    (
      'jaminan',
      'Apakah perlu menyerahkan kartu identitas sebagai jaminan?',
      'Saat ini pengelola tidak meminta jaminan kartu identitas (tanda pengenal).',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-11, 2026-12-08)'
    ),
    (
      'fasilitas',
      'Apakah tersedia galon air minum bersama?',
      'Tidak tersedia galon air minum bersama di Kost Umik Susi.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-12, 2026-12-08)'
    ),
    (
      'fasilitas',
      'Apakah Wi-Fi tersedia untuk semua kamar?',
      'Ya, Wi-Fi tersedia untuk semua kamar di Kost Umik Susi.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-13, 2026-12-08)'
    ),
    (
      'fasilitas',
      'Apakah diperbolehkan membawa atau parkir mobil?',
      'Parkir motor tersedia untuk penghuni. Untuk membawa atau parkir mobil, kapasitasnya terbatas sehingga perlu konfirmasi terlebih dahulu kepada pengelola melalui WhatsApp. Jalan menuju Kost Umik Susi sendiri dapat dilewati mobil.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-22 topik parkir, 2026-12-08)'
    ),
    (
      'keamanan',
      'Bagaimana keamanan di Kost Umik Susi?',
      'Tersedia CCTV dan pagar, serta setiap penghuni memegang kunci gerbang masing-masing.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-14, 2026-12-08)'
    ),
    (
      'layanan',
      'Apakah pengelola tinggal di lokasi kost?',
      'Pengelola tidak tinggal di lokasi kost, tetapi dapat dihubungi melalui WhatsApp dan membalas pesan di luar jam tengah malam.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-15, 2026-12-08)'
    ),
    (
      'layanan',
      'Bagaimana prosedur jika ada kerusakan di kamar atau area bersama?',
      'Kerusakan dapat dilaporkan langsung ke pengelola melalui WhatsApp. Lampu di dalam kamar menjadi tanggungan penghuni, sedangkan lampu lorong dan area bersama ditanggung pengelola.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-16, 2026-12-08)'
    ),
    (
      'listrik',
      'Apakah listrik sudah termasuk harga sewa kamar?',
      'Listrik sudah termasuk dalam harga sewa kamar, tetapi membawa setrika atau alat listrik berdaya tinggi dikenai biaya tambahan. Besaran pasti biaya tambahan tersebut perlu dikonfirmasi langsung kepada pengelola.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-18, 2026-12-08)'
    ),
    (
      'lainnya',
      'Apakah bisa booking kamar secara online?',
      'Belum tersedia layanan booking online. Calon penghuni dapat menghubungi pengelola melalui WhatsApp untuk konfirmasi langsung.',
      'draft',
      true,
      'Seed draf dari KB chatbot (static_faq.json, kb-faq-17, 2026-12-08)'
    )
)
INSERT INTO faq_entries (topic, question, answer, status, active, source_note, updated_at)
SELECT
  s.topic,
  s.question,
  s.answer,
  s.status,
  s.active,
  s.source_note,
  now()
FROM seed_rows s
WHERE NOT EXISTS (
  SELECT 1
  FROM faq_entries e
  WHERE e.topic = s.topic
    AND lower(trim(regexp_replace(e.question, '\s+', ' ', 'g')))
      = lower(trim(regexp_replace(s.question, '\s+', ' ', 'g')))
);

COMMIT;
