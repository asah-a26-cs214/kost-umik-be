# Catatan Biaya dan Kuota Cloud SQL dan Cloud Storage

Sumber: Google Cloud Console, akun billing "My Billing Account 1", proyek GCP `umik-susi-kel` (proyek yang menjalankan kost-umik-web, kost-umik-api, dan database kost-umik-db).
Diambil: 19 Desember 2026, sekitar pukul 21.00 WIB. Data billing tercatat sampai 18 Desember 2026.
Rentang laporan: Year to date (1 Januari - 18 Desember 2026), disaring hanya untuk layanan Cloud SQL dan Cloud Storage.

## 1. Biaya

| Layanan | Biaya pemakaian | Potongan kredit | Tagihan bersih |
|---|---|---|---|
| Cloud SQL | Rp78.347 | -Rp78.347 | Rp0 |
| Cloud Storage | Rp22 | -Rp22 | Rp0 |
| Jumlah | Rp78.369 | -Rp78.369 | Rp0 |

Rincian per SKU:

| SKU | Layanan | Pemakaian | Biaya |
|---|---|---|---|
| Cloud SQL for PostgreSQL: Zonal - Micro instance in Jakarta | Cloud SQL | 255,9 jam | Rp64.380 |
| Cloud SQL for PostgreSQL: Zonal - Standard storage in Jakarta | Cloud SQL | 3,44 GiB-bulan | Rp13.959 |
| Network Internet Data Transfer Out (Americas, APAC, EMEA) | Cloud SQL | di bawah 0,01 GiB | Rp8 |
| Multi-Region Standard Class A Operations | Cloud Storage | 98 operasi | Rp18 |
| Standard Storage Jakarta | Cloud Storage | 0,01 GiB-bulan | Rp3 |
| SKU lain (transfer data, operasi Class B, unduhan) | keduanya | - | Rp0 |

Catatan:
- Biaya Cloud SQL mulai tercatat 8 Desember 2026. Sejak itu biayanya sekitar Rp7.349 per hari, atau kira-kira Rp220 ribu per 30 hari bila instance terus menyala.
- Seluruh biaya ditutup kredit bulanan "Google Developer Program premium benefit" (nilai Rp181.835 dan Rp183.635). Kredit ini berlaku untuk semua layanan di akun billing yang sama, bukan khusus Cloud SQL.
- Belum ada anggaran (budget) atau batas belanja untuk proyek `umik-susi-kel`. Satu-satunya anggaran di akun ini (budget-umik-susi, Rp1.000 per bulan) terpasang di proyek lama "Kost Umik Susi".

## 2. Kuota dan kapasitas

Cloud SQL, instance `kost-umik-db`:
- PostgreSQL 16.16, edisi Enterprise
- Mesin 1 vCPU, memori 628,74 MiB (kelas Micro)
- Penyimpanan SSD 10 GiB, penambahan penyimpanan otomatis aktif
- Region asia-southeast2 (Jakarta), zona asia-southeast2-b, single zone (tidak high availability)
- Backup otomatis dan point-in-time recovery belum aktif

Cloud Storage, bucket di proyek `umik-susi-kel`:
- `kost-umik-photos-umik-susi-kel`: region asia-southeast2, kelas Standard, akses publik diberikan (untuk foto kamar)
- `umik-susi-kel_cloudbuild` dan `386787492191-global-cloudbuild-logs`: multi-region us, kelas Standard (dibuat otomatis oleh Cloud Build)
- Pemakaian penyimpanan masih sangat kecil (0,01 GiB-bulan di Jakarta)

## 3. Tangkapan layar

1. `01-billing-per-layanan.jpg`: laporan billing per layanan (Cloud SQL dan Cloud Storage, proyek umik-susi-kel)
2. `02-billing-per-sku.jpg`: laporan billing per SKU
3. `03-kredit-billing.jpg`: daftar kredit Google Developer Program
4. `04-cloudsql-ringkasan.jpg`: ringkasan instance kost-umik-db
5. `05-cloudsql-konfigurasi.jpg`: konfigurasi instance (vCPU, memori, SSD, backup)
6. `06-storage-bucket.jpg`: daftar bucket Cloud Storage
