# Audit Checklist & Tech Stack — Kost Umik Susi (Full-Stack)

Evaluasi pemenuhan **Main Quest (Wajib)** dan **Side Quest (Nilai Tambah)** pada kolom **Front End and Back End (Full-Stack)** berdasarkan kode aktual di `kost-umik-susi-fe` dan `kost-umik-be` serta deployment aktif di Google Cloud Platform (`umik-susi-kel`).

> **Catatan:** Repo tim **Gen AI** dan **Data Science** berada di luar workspace ini, sehingga checklist di bawah berfokus pada bagian **Full-Stack** beserta titik integrasinya.

---

## Ringkasan Status

| Kategori | Terpenuhi | Sebagian / Perlu Cek | Belum |
|---|---:|---:|---:|
| **Main Quest (Wajib)** | 6 / 6 | 0 | 0 |
| **Side Quest — Arsitektur & Teknologi** | 4 / 5 | 0 | 1 |
| **Side Quest — Integrasi & Data** | 1 / 4 | 1 | 2 |
| **Side Quest — Keandalan** | 2 / 2 | 0 | 0 |
| **Side Quest — Pengalaman Pengguna** | 1 / 2 | 1 | 0 |
| **Side Quest — Kolaborasi & Distribusi** | 2 / 3 | 1 | 0 |

---

## 1. Main Quest (Minimum Viable Product) / Checklist Wajib

- [x] **Menyelesaikan satu masalah UMKM yang jelas untuk pengguna yang spesifik**
  - Menyediakan katalog kamar online dan panel manajemen ketersediaan kamar untuk pengelola dan calon penghuni **Kost Umik Susi** (Surabaya).
- [x] **Memiliki minimal 2 fitur utama yang menjawab masalah tersebut**
  - **Fitur Publik:** Katalog kamar terverifikasi, filter (status, AC, rentang harga), detail kamar, Share QR, dan tautan WhatsApp otomatis.
  - **Fitur Admin:** Login JWT (`httpOnly` cookie), Dashboard ringkasan kamar, CRUD kamar + fasilitas, upload & manajemen foto sampul, serta pengaturan profil properti.
- [x] **Memberikan hasil yang sesuai dengan aksi atau input pengguna**
  - Filter kamar, tambah/edit/hapus kamar, ubah status ketersediaan, upload foto ke GCS, dan update info properti langsung tersimpan dan tercermin di aplikasi.
- [x] **Memberi tanda yang jelas saat aksi berhasil, gagal, atau sedang diproses**
  - Loading state, validasi form per field di FE (`src/utils/adminValidation.js`), serta respons error terstruktur di BE (`src/middleware/error.js`).
- [x] **Mudah digunakan pelaku UMKM dengan panduan yang jelas**
  - Antarmuka berbahasa Indonesia dengan label, petunjuk format file/harga/ukuran, dan navigasi sederhana.
- [x] **Dapat diakses publik secara online melalui browser, termasuk di ponsel**
  - Frontend live: https://kost-umik-web-occyelso6q-et.a.run.app
  - Backend live: https://kost-umik-api-occyelso6q-et.a.run.app
  - Tampilan responsif menggunakan Tailwind CSS v4.

---

## 2. Side Quest / Checklist Opsional (Nilai Tambah)

### Arsitektur & Teknologi

- [x] **Front-end dan Back-end dibangun terpisah (decoupled) dan saling terhubung melalui networking call**
  - Repo & service terpisah: `asah-a26-cs214/kost-umik-susi-fe` (`kost-umik-web`) dan `asah-a26-cs214/kost-umik-be` (`kost-umik-api`).
- [x] **Front-end dibangun dengan module bundler (seperti Vite atau Webpack)**
  - Menggunakan **Vite 8** (`vite@^8.4.0`) + **React 19**.
- [x] **Back-end dibangun dengan Express dan URL API sesuai konvensi (misal: `/api/v1/resource`)**
  - Menggunakan **Express 5** (`express@^5.1.0`) dengan pola `/api/rooms`, `/api/property`, `/api/events`, `/api/chat`, `/api/auth/*`, `/api/admin/*`.
  - *Catatan opsional:* Bisa ditambahkan alias/prefix `/api/v1/...` jika rubrik mewajibkan versioning eksplisit.
- [x] **Antarmuka menggunakan CSS framework dan UI component modern**
  - Menggunakan **Tailwind CSS v4** (`@tailwindcss/vite`), **Lucide React** (`lucide-react`), dan `qrcode.react`.
- [ ] **Networking calls menggunakan Axios**
  - **Status:** Belum — saat ini FE (`src/api/admin.js`, `src/api/auth.js`, `src/services/api.js`) masih memakai `fetch` bawaan browser.

### Integrasi & Data

- [x] **Data tersimpan secara persisten**
  - **Database:** Google Cloud SQL PostgreSQL 16 (`umik-susi-kel:asia-southeast2:kost-umik-db`, database `kost_umik`).
  - **Object Storage:** Google Cloud Storage (`kost-umik-photos-umik-susi-kel`) untuk foto kamar.
- [ ] **Layanan Gen AI diakses melalui Backend, bukan langsung dari Frontend** *(Sebagian — Siap di BE)*
  - **Sudah di BE:** `POST /api/chat` mem-proxy request ke `{FASTAPI_URL}/chat` dengan timeout `AbortController` dan fallback FAQ statis.
  - **Belum selesai:** Belum ada komponen UI chatbot di FE, dan kontrak endpoint masih perlu diselaraskan dengan `kost-umik-susi-ai` (`POST /chat` vs `POST /api/v1/chat`).
- [ ] **Hasil tim Data Science (dasbor, prediksi, atau rekomendasi) tampil pada fitur yang relevan**
  - **Sudah di BE:** Endpoint `GET /api/rooms/popular` dan tabel `popularity_reference` sudah tersedia.
  - **Belum selesai:** Data `popularity_reference` masih kosong (0 baris) dan belum ditampilkan di UI FE.
- [ ] **Riwayat hasil layanan Gen AI tersimpan di database**
  - **Status:** Belum — belum ada tabel `chat_history` / `chat_logs` di `kost-umik-be/db/schema.sql` dan belum ada query penyimpanan di `POST /api/chat`.

### Keandalan

- [x] **Backend memvalidasi data menggunakan schema validation (seperti Joi)**
  - Menggunakan **Zod v4** (`zod@^4.6.7`) di seluruh rute publik, autentikasi, dan admin.
- [x] **Menangani kegagalan aplikasi maupun layanan Gen AI dan Data Science dengan pesan yang jelas**
  - Error handler global (`src/middleware/error.js`) memetakan error Zod, `HttpError`, Multer, dan Postgres ke respons JSON terstruktur; `POST /api/chat` mengembalikan fallback FAQ + tautan WhatsApp bila FastAPI timeout/down.

### Pengalaman Pengguna

- [ ] **Mockup dibuat sebelum pengembangan** *(Perlu verifikasi di luar repo)*
  - Cek ketersediaan file desain/Figma tim sebelum development dimulai.
- [x] **Antarmuka responsif dengan keputusan desain yang jelas, bukan sekadar mengikuti template umum**
  - Desain responsif khusus katalog kamar, detail kamar + QR/WA, dan panel admin Kost Umik Susi.

### Kolaborasi & Distribusi

- [x] **Riwayat kode dikelola dengan Git dan GitHub (atau layanan sejenis)**
  - Kedua repo dikelola di GitHub org `asah-a26-cs214` dengan alur PR serta CI/CD otomatis via GitHub Actions (`.github/workflows/ci.yml` dan `cd.yml`).
- [ ] **Kontrak API atau format data disepakati dengan tim Gen AI dan Data Science sebelum pengembangan** *(Perlu penyelarasan)*
  - Dokumentasi kontrak BE sudah lengkap di `kost-umik-be/README.md`, tetapi kontrak chatbot `POST /api/chat` dengan `kost-umik-susi-ai` masih tercatat berbeda.
- [x] **Aplikasi di-deploy ke layanan gratis atau free tier**
  - Deploy otomatis ke **Google Cloud Run** (`kost-umik-web` & `kost-umik-api`) dengan Artifact Registry, Cloud SQL, dan GCS.

---

## 3. Rekomendasi Prioritas untuk Melengkapi Side Quest

1. **Migrasi `fetch` → `axios` di `kost-umik-susi-fe`** *(cepat, risiko rendah)*
   - Tambah dependensi `axios`, buat instance terpusat dengan `baseURL` & `withCredentials: true`, lalu ganti pemanggilan di `src/api/auth.js`, `src/api/admin.js`, dan `src/services/api.js`.
2. **Simpan riwayat chat Gen AI ke PostgreSQL (`kost-umik-be`)**
   - Tambahkan tabel `chat_logs` (misal: `id`, `session_id`, `user_message`, `bot_reply`, `is_fallback`, `created_at`) di `db/schema.sql` dan simpan setiap interaksi pada `POST /api/chat`.
3. **Integrasi Chatbot AI end-to-end (BE + FE + Gen AI)**
   - Selaraskan kontrak `POST /api/chat` dengan `kost-umik-susi-ai` (`POST /api/v1/chat`), set `FASTAPI_URL` di Cloud Run `kost-umik-api`, lalu pasang widget chatbot di FE.
4. **Tampilkan hasil Data Science di FE**
   - Isi tabel `popularity_reference` dari output tim Data Science dan tampilkan badge/bagian **Kamar Paling Diminati** di `CatalogPage` menggunakan `GET /api/rooms/popular`.
