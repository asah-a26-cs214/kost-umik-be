# Kost Umik Susi — Backend REST API (`kost-umik-be`)

Backend REST API (`kost-umik-api`) berbasis Node.js + Express 5 + PostgreSQL
untuk sistem katalog dan pengelolaan kamar **Kost Umik Susi** (Surabaya),
dibangun oleh **Tim Capstone A26-CS214** (Asah 2026).

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
  - [Hubungan Antar-Project (Cross-Project Relationship)](#hubungan-antar-project-cross-project-relationship)
- [2. Key Features](#2-key-features)
- [3. Technology Stack](#3-technology-stack)
- [4. System Architecture](#4-system-architecture)
- [5. Project Directory Structure](#5-project-directory-structure)
- [6. Module & Feature Mapping](#6-module--feature-mapping)
- [7. Application Workflow](#7-application-workflow)
- [8. API Documentation](#8-api-documentation)
  - [Sistem, Aset Statis, Sitemap & Pratinjau Open Graph](#sistem-aset-statis-sitemap--pratinjau-open-graph)
  - [API Publik (`/api`)](#api-publik-api)
  - [Autentikasi Admin (`/api/auth`)](#autentikasi-admin-apiauth)
  - [API Admin (`/api/admin`)](#api-admin-apiadmin)
- [9. Database Structure, Migrasi & Seed](#9-database-structure-migrasi--seed)
- [10. Configuration & Environment](#10-configuration--environment)
- [11. Installation & Setup](#11-installation--setup)
- [12. Running & Testing](#12-running--testing)
- [13. Important Files & Entry Points](#13-important-files--entry-points)
- [14. Known Limitations & Technical Notes](#14-known-limitations--technical-notes)

---

## 1. Project Overview

- **Nama Paket:** `kost-umik-api` (pada [package.json](package.json), versi
  `1.0.0`, ESM)
- **Tujuan & Ruang Lingkup:**
  - Menyajikan katalog kamar terverifikasi (`is_active = true` dan
    `verification_status = 'verified'`; katalog produksi saat ini terdiri dari
    **20 kamar `A-1`–`A-4` dan `B-1`–`B-16`**, sementara kamar lama kode
    `C`/`D` dinonaktifkan tanpa dihapus), filter kamar, pemisahan fasilitas
    kamar vs. fasilitas bersama (`facilities.scope`), detail kamar dengan
    tautan WhatsApp otomatis, perkiraan tanggal tersedia (`available_from`),
    daftar **Paling banyak ditanyakan** (berdasarkan klik tombol WhatsApp 30
    hari terakhir WIB), profil kost, daftar FAQ **Biaya & Aturan**, serta
    sitemap XML dinamis (`/sitemap.xml`).
  - Mencatat _event_ interaksi publik (`room_view`, `wa_click` beserta sumber
    promosi opsional), rekap kunjungan harian anonim (`POST /api/visits`),
    metadata anonim chatbot (`chat_events`), dan riwayat jawaban chatbot yang
    disamarkan (`chat_answers`, retensi otomatis 90 hari) tanpa menyimpan
    pertanyaan atau data pribadi (PII) pengunjung.
  - Menyediakan proxy chatbot hybrid `POST /api/chat` (data aktual PostgreSQL +
    Knowledge Base RAG AI + fallback WhatsApp) serta proxy prediksi harga
    (`GET /api/price-options`, `POST /api/predict-price`) dan pratinjau Open
    Graph (`/share/*`).
  - Menyediakan autentikasi JWT berbasis cookie `httpOnly` dan panel admin
    terlindungi untuk CRUD kamar & fasilitas kamar, ubah status cepat + tanggal
    tersedia, aktif/nonaktif kamar (_soft toggle_), ringkasan kelengkapan data
    kamar, upload foto terkompresi WebP (GCS/disk lokal), manajemen FAQ Biaya &
    Aturan, profil properti (termasuk `shared_facilities` dan validasi
    `official_data_from`), catatan perawatan berbasis database
    (`maintenance_logs`), ringkasan bulanan pemilik, indikator usaha 30 hari,
    perbandingan saluran promosi 2×28 hari, siklus hunian per kamar, riwayat
    jawaban chatbot tersamar & rekap topik chat belum terjawab, serta ekspor
    CSV UTF-8.
  - Menyediakan tabel pencatatan migrasi/seed (`schema_migrations`) dan skrip
    baca-saja `npm run db:status` untuk memeriksa berkas SQL yang belum
    dijalankan.
- **Target Pengguna:**
  1. **Calon Penghuni (Publik):** Mengakses katalog, detail kamar, halaman
     Biaya & Aturan, kontak WhatsApp, chatbot, dan prediksi harga melalui
     frontend.
  2. **Pengelola / Admin Kost:** Login untuk mengelola data, status aktif, &
     foto kamar, status ketersediaan, FAQ Biaya & Aturan, catatan perawatan,
     profil properti, serta memantau ringkasan bulanan, indikator usaha,
     perbandingan saluran promosi, siklus hunian, dan unduhan CSV.

### Hubungan Antar-Project (Cross-Project Relationship)

Project ini berada di tengah arsitektur **3-repo terpisah** Tim A26-CS214:

| Project                                          | Peran                                                       | Hubungan dengan `kost-umik-be`                                                                                                                                                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`../kost-umik-susi-fe/`](../kost-umik-susi-fe/) | Frontend SPA (React 19 + Vite 8)                            | Memanggil `/api/rooms`, `/api/rooms/popular`, `/api/rooms/:code`, `/api/faqs`, `/api/property`, `/api/events`, `/api/visits`, `/api/chat`, `/api/price-options`, `/api/predict-price`, `/api/auth/*`, `/api/admin/*`, serta mem-proxy `/sitemap.xml` dan `/share/*` via Nginx. |
| [`../kost-umik-susi-ai/`](../kost-umik-susi-ai/) | Layanan AI FastAPI / Gradio (RAG Chatbot & Prediksi Harga)  | Dipanggil server-to-server melalui [src/lib/aiClient.js](src/lib/aiClient.js) (`FASTAPI_URL` / `AI_API_URL`) untuk `/api/chat`, `/api/price-options`, dan `/api/predict-price`, serta dapat membaca data kamar melalui `GET /api/internal/rooms`.            |

---

## 2. Key Features

1. **Katalog Publik & Filter ([src/routes/public.js](src/routes/public.js)):**
   Menyajikan kamar aktif terverifikasi (saat ini **20 kamar `A-1`–`A-4` dan
   `B-1`–`B-16`**; kamar lama kode `C`/`D` dinonaktifkan) dengan filter
   `status`, `ac`, `min_price`, `max_price`, tanggal perkiraan tersedia
   `available_from`, fasilitas khusus kamar saja, serta lookup `:code`
   _case-insensitive_ dengan `whatsapp_url` dinamis dari `wa_message_template`.
2. **Kamar "Paling banyak ditanyakan" (`GET /api/rooms/popular`, PR #4):**
   Menghitung klik tombol WhatsApp (`event_type = 'wa_click'`, `is_demo = false`)
   pada kamar aktif terverifikasi selama **30 hari terakhir (WIB)** menggunakan
   [src/lib/mostAsked.js](src/lib/mostAsked.js) dan
   [src/lib/wibDate.js](src/lib/wibDate.js). Mengembalikan maksimal 3 kamar
   dengan peringkat kompetisi saat seri, atau `state: 'empty'` yang transparan
   jika belum ada klik.
3. **Tanggal Perkiraan Tersedia (`available_from`, PR #4):**
   Kamar berstatus `occupied` dapat menyimpan `available_from` (`YYYY-MM-DD`,
   rentang maksimal 6 bulan WIB ke depan); otomatis dikosongkan bila status
   berubah ke selain `occupied`. Kamar yang tanggalnya sudah lewat dilaporkan
   pada `overdue_available_rooms` di `GET /api/admin/summary`.
4. **Biaya & Aturan + Manajemen FAQ (`GET /api/faqs`, `/api/admin/faqs*`, PR #4, #14–#15):**
   Mengelola entri FAQ dalam **15 topik baku** ([src/lib/faq.js](src/lib/faq.js))
   dengan siklus `draft` → `verified` dan penanda `active` tanpa menghapus
   riwayat baris. Hanya entri `verified` & `active` yang tampil ke publik (tanpa
   `source_note`), dilengkapi kolom profil kost tambahan (`gender`,
   `electricity_included`, `shared_facilities`) serta seed SQL `001`–`002`
   (19 entri FAQ terverifikasi yang selaras dengan basis pengetahuan chatbot &
   web acuan).
5. **Pelacakan Interaksi & Atribusi Trafik Anonim (`POST /api/events`, `POST /api/visits`, PR #5):**
   - `POST /api/events` mencatat `room_view` dan `wa_click` beserta sumber
     promosi opsional (`poster`, `bagikan`, `tautan`, `langsung`); sesi admin
     otomatis ditandai `is_demo = true`.
   - `POST /api/visits` mengakumulasi counter harian WIB di
     `catalog_daily_metrics` per sumber kunjungan, halaman, dan penggunaan
     saringan (nol data pribadi; sesi admin dilewati).
6. **Ringkasan Bulanan Pemilik (`GET /api/admin/owner-summary`, PR #5, #9, #10):**
   Menghasilkan ringkasan bulanan WIB ([src/lib/ownerSummary.js](src/lib/ownerSummary.js)):
   komposisi kamar, perpindahan status dari `room_status_events`, daftar kamar
   kosong terlama, trafik & klik WA per sumber, rekap metadata chatbot & topik
   chat belum terjawab dari `chat_events`, ringkasan catatan perawatan bulanan
   dari `maintenance_logs`, saran operasional, serta pemisahan status masa uji
   coba vs. data resmi menggunakan `property_settings.official_data_from`
   (divalidasi agar tidak bisa memakai tanggal masa depan WIB).
7. **Indikator Usaha 30 Hari, Perbandingan Saluran 2×28 Hari, Siklus Hunian & Ekspor CSV UTF-8 (`GET /api/admin/indicators*`, PR #6, #8, #9, #10):**
   - Menyajikan tren keterisian bulanan yang dapat disaring menurut `rumah`,
     `ac`, dan `periode`, kamar kosong terlama, rekap trafik & chatbot 30 hari
     termasuk **topik chat belum terjawab** ([src/lib/indicators.js](src/lib/indicators.js)).
   - **Perbandingan saluran promosi 2×28 hari** ([src/lib/promotionChannels.js](src/lib/promotionChannels.js))
     membandingkan performa 4 saluran (`poster`, `bagikan`, `tautan`, `langsung`)
     antara 28 hari terakhir vs. 28 hari sebelumnya setelah minimal **56 hari
     sejak `official_data_from`** (status `unset` / `waiting` / `ready`).
   - **Siklus hunian per kamar** (`GET /api/admin/indicators/occupancy-cycles`,
     [src/lib/occupancyCycles.js](src/lib/occupancyCycles.js)) menghitung
     durasi siklus terisi/kosong, median hari kosong, kekosongan berjalan,
     penanda perawatan berulang, dan hari peninjauan dengan isolasi data uji
     coba/demo.
   - Mengekspor CSV UTF-8 sesuai RFC 4180 tanpa data pribadi
     ([src/lib/indicatorsCsv.js](src/lib/indicatorsCsv.js)) untuk
     `jenis=status` (riwayat perubahan status kamar) dan `jenis=harian` (rekap
     harian sumber kunjungan, klik WA, dan saringan).
8. **Catatan Perawatan Berbasis Database (`/api/admin/maintenance*`, PR #10):**
   Menyimpan catatan perawatan kamar & area bersama di tabel `maintenance_logs`
   ([src/lib/maintenance.js](src/lib/maintenance.js)) dengan 7 kategori baku,
   status `reported` → `in_progress` → `done`, validasi anti-PII (menolak nomor
   telepon/email) tanpa data biaya, serta terintegrasi ke `GET /api/admin/summary`,
   `GET /api/admin/owner-summary`, dan `GET /api/admin/indicators/occupancy-cycles`.
9. **Aktif/Nonaktif Kamar & Kelengkapan Data Kamar (`PATCH /api/admin/rooms/:id/active`, `GET /api/admin/summary`, PR #11):**
   - Pengelola dapat menonaktifkan/mengaktifkan kembali kamar (`is_active`)
     secara _soft toggle_ tanpa menghapus riwayat atau foto kamar, sambil
     mencatat perubahan di `room_status_events`.
   - `GET /api/admin/summary` menyertakan `incomplete_rooms`
     ([src/lib/roomCompleteness.js](src/lib/roomCompleteness.js)) untuk
     mendeteksi kamar aktif tanpa foto, tanpa ukuran, tanpa fasilitas, atau
     status lama belum diperbarui.
10. **Chatbot Hybrid AI, Riwayat Jawaban Tersamar & Prediksi Harga (`POST /api/chat`, `GET /api/admin/chat-answers`, `GET /api/price-options`, `POST /api/predict-price`, PR #13, #16):**
    - Menggabungkan jawaban dinamis dari data kamar PostgreSQL
      ([src/lib/chatDynamic.js](src/lib/chatDynamic.js)), guardrail OOC/keluhan,
      dan Knowledge Base RAG dari layanan AI
      ([src/lib/aiClient.js](src/lib/aiClient.js)). Untuk pertanyaan fasilitas
      bersama, jawaban menjelaskan fasilitas untuk semua penghuni tanpa
      mendaftarnya per kamar.
    - Mencatat metadata anonim ke `chat_events` serta menyimpan jawaban chatbot
      yang sudah disamarkan ke tabel `chat_answers` (migrasi `004`,
      [src/lib/chatAnswers.js](src/lib/chatAnswers.js)): alamat/tautan/kontak
      disamarkan, teks dipotong hingga `≤ 2000` karakter, `confidence` dibatasi
      `0..1` (atau `null`), retensi otomatis 90 hari, tanpa menyimpan pertanyaan
      maupun identitas pengunjung, dan kegagalan simpan tidak menggagalkan chat.
      Endpoint `GET /api/admin/chat-answers` menyajikan maksimal 50 jawaban
      terbaru (`no-store`) dan menyuplai **topik chat belum terjawab** pada
      indikator admin.
    - Endpoint `/api/price-options` dan `/api/predict-price` mem-proxy model
      prediksi harga layanan AI (`kost-umik-susi-ai`) untuk halaman publik
      maupun perkiraan harga pasar di form tambah/edit kamar panel admin.
11. **Pemisahan Fasilitas Bersama vs. Fasilitas Kamar (`facilities.scope`, PR #16):**
    Migrasi `005` menambahkan kolom `facilities.scope` (`'room' | 'shared'`)
    tanpa menghapus data lama. Fasilitas bersama (Dapur bersama, Listrik, Parkir
    motor, WiFi, dll.) ditandai `scope = 'shared'` dan dikelola terpusat pada
    `property_settings.shared_facilities`; `GET /api/admin/facilities` hanya
    mengembalikan fasilitas kamar (`scope = 'room'`), sementara
    [src/lib/sharedFacilities.js](src/lib/sharedFacilities.js) dan
    [src/rooms.js](src/rooms.js) memastikan respons kamar publik/admin tidak
    mengulang fasilitas bersama per kamar.
12. **Sitemap Dinamis & Pratinjau Open Graph (`/sitemap.xml`, `/share/*`, PR #18):**
    - `GET /sitemap.xml` ([src/routes/sitemap.js](src/routes/sitemap.js),
      [src/lib/sitemap.js](src/lib/sitemap.js)) menghasilkan XML dinamis dari
      halaman publik (`/`, `/biaya-dan-aturan` bila terdapat FAQ terverifikasi
      aktif) dan kamar aktif terverifikasi non-simulasi; kamar nonaktif, draf,
      simulasi, serta `/admin/*` tidak pernah disertakan (`Cache-Control: public, max-age=300`).
    - `/share/*` menyajikan HTML meta Open Graph dinamis dan thumbnail JPEG
      terkompresi via `sharp` untuk tautan katalog dan detail kamar saat
      dibagikan ke WhatsApp/sosmed.
13. **Autentikasi Admin & Upload Foto WebP Dual-Backend (PR #17):**
    Verifikasi `bcryptjs`, JWT 8 jam pada cookie `httpOnly` (`admin_token`),
    validasi _magic bytes_, optimasi gambar otomatis ke WebP via `sharp`
    ([src/lib/upload.js](src/lib/upload.js)), dan penyimpanan ke Google Cloud
    Storage (`GCS_BUCKET_NAME`) atau disk lokal (`UPLOAD_DIR`) lengkap dengan
    rollback file saat transaksi gagal. Foto sampul WebP untuk 20 kamar aktif
    (`A-1`–`A-4` dan `B-1`–`B-16`) didaftarkan lewat seed `003`.
14. **Pencatatan Migrasi & Seed (`schema_migrations` & `npm run db:status`, PR #19):**
    Migrasi `006` menambahkan tabel `schema_migrations` yang mencatat seluruh
    migrasi `001`–`006` dan seed `001`–`003`, dilengkapi skrip baca-saja
    [scripts/check-migrations.js](scripts/check-migrations.js)
    (`npm run db:status`) untuk memeriksa berkas SQL yang belum dijalankan.

---

## 3. Technology Stack

| Kategori         | Paket / Teknologi                                                                   | Versi (`package.json` / `Dockerfile`)                      | Fungsi                                                            |
| ---------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| Runtime          | Node.js (ESM)                                                                       | `>=22` (`node:26-alpine` di Docker & CI)                   | Eksekusi server HTTP & built-in test runner                       |
| Web Framework    | `express`                                                                           | `^5.1.0`                                                   | Routing & error forwarding async native                           |
| Database         | PostgreSQL (`pg`)                                                                   | `^8.13.0`                                                  | Pool koneksi & transaksi SQL                                      |
| Validasi         | `zod`                                                                               | `^4.6.7`                                                   | Validasi request body, query, dan params                          |
| Keamanan & Auth  | `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit` | `^9.0.2`, `^2.4.3`, `^1.4.7`, `^8.0.0`, `^2.8.5`, `^7.4.0` | JWT cookie, hash password, header keamanan, CORS, rate limiting   |
| Upload & Gambar  | `multer`, `sharp`, `@google-cloud/storage`                                          | `^2.0.0`, `^0.35.6`, `^9.0.0`                              | Upload multipart, kompresi WebP/thumbnail, penyimpanan GCS/lokal  |
| Konfigurasi      | `dotenv`                                                                            | `^16.4.5`                                                  | Memuat `.env` saat startup                                        |
| Testing & CI/CD  | `node:test`, GitHub Actions                                                         | Built-in Node, `.github/workflows/*.yml`                   | 82 unit test (`npm test` / `node --test`), cek sintaks, CD Cloud Run |

---

## 4. System Architecture

Aplikasi menggunakan arsitektur Express 5 berlapis ringan (_flat modular
layout_) dengan helper domain teruji di `src/lib/`.

```mermaid
flowchart LR
  FE["kost-umik-susi-fe / Klien HTTP"] -->|"CORS + Cookie admin_token"| MW["Express 5 Middleware (helmet, cors, json 100kb, rateLimit 300/m)"]
  MW --> Health["GET /health"]
  MW --> Uploads["GET /uploads/* (hanya jika GCS_BUCKET_NAME kosong)"]
  MW --> Sitemap["GET /sitemap.xml (src/routes/sitemap.js)"]
  MW --> Share["/share (src/routes/share.js)"]
  MW --> Pub["/api (src/routes/public.js)"]
  MW --> Auth["/api/auth (src/routes/auth.js)"]
  MW --> Adm["/api/admin + requireAdmin (src/routes/admin.js)"]
  Sitemap --> DB["PostgreSQL Pool (src/db.js)"]
  Share --> DB
  Pub --> DB
  Auth --> DB
  Adm --> DB
  Adm --> Storage["Upload Storage (GCS atau Disk Lokal)"]
  Pub -->|"aiClient.js (chat & predict-price)"| AI["kost-umik-susi-ai / Fallback"]
```

---

## 5. Project Directory Structure

| Path                                               | Tipe      | Fungsi                                                                                                                                   |
| -------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [package.json](package.json)                       | File      | Metadata `kost-umik-api`, skrip CLI (`start`, `dev`, `test`, `db:schema`, `db:status`, `admin:create`), dan dependensi                    |
| [Dockerfile](Dockerfile)                           | File      | Image produksi `node:26-alpine` (port `8080`, `npm ci --omit=dev`)                                                                       |
| [.env.example](.env.example)                       | File      | Template variabel environment lokal & Google Cloud                                                                                       |
| [.github/workflows/](.github/workflows/)           | Direktori | Workflow GitHub Actions CI ([ci.yml](.github/workflows/ci.yml): `node --check` + `npm test`) & CD ([cd.yml](.github/workflows/cd.yml))   |
| [db/schema.sql](db/schema.sql)                     | File      | Skema dasar DDL PostgreSQL idempoten + seed 9 fasilitas awal                                                                             |
| [db/migrations/](db/migrations/)                   | Direktori | Migrasi SQL aditif & idempoten (`001`–`006`: `001_group2_available_from_faq_profile.sql`, `002_group3_summary_and_tracking.sql`, `003_maintenance_logs.sql`, `004_chat_answers.sql`, `005_shared_facilities_scope.sql`, `006_schema_migrations.sql`) |
| [db/seeds/](db/seeds/)                             | Direktori | Seed SQL non-destruktif & idempoten (`001_faq_from_ai_kb_draft.sql`, `002_faq_sync_verified_reference.sql`, `003_room_photos_from_reference.sql`) |
| [scripts/check-migrations.js](scripts/check-migrations.js) | File | Utilitas CLI baca-saja (`npm run db:status`) untuk memeriksa migrasi & seed terhadap `schema_migrations`                                 |
| [scripts/create-admin.js](scripts/create-admin.js) | File      | Utilitas CLI untuk membuat/memperbarui akun admin (`bcrypt` cost 12)                                                                     |
| [src/server.js](src/server.js)                     | File      | Entry point server HTTP (`0.0.0.0:PORT`) & _graceful shutdown_                                                                           |
| [src/app.js](src/app.js)                           | File      | Perakitan aplikasi Express, middleware global, `/health`, `/uploads`, `/sitemap.xml`, `/share`, dan mounting rute                        |
| [src/config.js](src/config.js)                     | File      | Pembacaan `.env` & validasi fail-fast saat startup                                                                                       |
| [src/db.js](src/db.js)                             | File      | Konfigurasi `pg.Pool` (Cloud SQL socket / `DATABASE_URL`), `query()`, dan `withTx()`                                                     |
| [src/errors.js](src/errors.js)                     | File      | Kelas `HttpError` untuk error HTTP terkontrol                                                                                            |
| [src/rooms.js](src/rooms.js)                       | File      | Query `ROOM_SELECT` (agregasi JSON fasilitas + `scope` & foto + `available_from`), `fileUrl()`, dan `mapRoom()` (hanya fasilitas kamar)  |
| [src/property.js](src/property.js)                 | File      | Helper `getProperty()`, `toPublicProperty()`, dan `buildWaUrl()`                                                                         |
| [src/lib/](src/lib/)                               | Direktori | Logika domain & 82 unit test (`aiClient`, `chatAnswers`, `chatDynamic`, `chatHelpers`, `faq`, `indicators`, `indicatorsCsv`, `maintenance`, `mostAsked`, `occupancyCycles`, `ownerSummary`, `promotionChannels`, `roomCompleteness`, `schemaMigrations`, `sharedFacilities`, `shareMeta`, `sitemap`, `trafficSource`, `upload`, `wibDate`) |
| [src/middleware/](src/middleware/)                 | Direktori | Cookie `admin_token` ([auth.js](src/middleware/auth.js)) dan handler error ([error.js](src/middleware/error.js))                         |
| [src/routes/](src/routes/)                         | Direktori | Router Express: [public.js](src/routes/public.js), [auth.js](src/routes/auth.js), [admin.js](src/routes/admin.js), [share.js](src/routes/share.js), [sitemap.js](src/routes/sitemap.js) |

---

## 6. Module & Feature Mapping

| Modul / Fitur               | Lokasi File                                                                                                                                   | Tanggung Jawab & Alur                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Bootstrap & Konfigurasi     | [src/server.js](src/server.js), [src/app.js](src/app.js), [src/config.js](src/config.js)                                                      | Memvalidasi `JWT_SECRET` dan konfigurasi DB saat startup, mengaktifkan middleware keamanan, dan menangani `SIGINT`/`SIGTERM`.              |
| Akses Database, Migrasi & Seed | [src/db.js](src/db.js), [db/schema.sql](db/schema.sql), [db/migrations/](db/migrations/), [db/seeds/](db/seeds/), [src/lib/schemaMigrations.js](src/lib/schemaMigrations.js), [scripts/check-migrations.js](scripts/check-migrations.js) | Mengelola `pg.Pool`, wrapper transaksi `withTx(fn)`, skema dasar, migrasi `001`–`006`, seed `001`–`003`, serta pengecekan status `schema_migrations`. |
| Katalog, Populer, Fasilitas & FAQ | [src/routes/public.js](src/routes/public.js), [src/rooms.js](src/rooms.js), [src/lib/sharedFacilities.js](src/lib/sharedFacilities.js), [src/lib/mostAsked.js](src/lib/mostAsked.js), [src/lib/faq.js](src/lib/faq.js), [src/lib/wibDate.js](src/lib/wibDate.js) | Katalog publik + `available_from`, pemisahan fasilitas kamar vs. fasilitas bersama (`facilities.scope`), peringkat klik WA 30 hari WIB, dan daftar FAQ terverifikasi aktif. |
| Chatbot Hybrid, Riwayat & Harga AI | [src/routes/public.js](src/routes/public.js), [src/lib/aiClient.js](src/lib/aiClient.js), [src/lib/chatDynamic.js](src/lib/chatDynamic.js), [src/lib/chatHelpers.js](src/lib/chatHelpers.js), [src/lib/chatAnswers.js](src/lib/chatAnswers.js) | Menggabungkan fakta kamar DB, guardrail, dan layanan AI FastAPI/Gradio; mencatat metadata anonim `chat_events` serta jawaban tersamar `chat_answers` (retensi 90 hari, nol PII). |
| Pelacakan Trafik & Event    | [src/routes/public.js](src/routes/public.js), [src/lib/trafficSource.js](src/lib/trafficSource.js)                                            | `POST /api/events` (sumber promosi opsional, `is_demo` untuk admin) dan `POST /api/visits` (counter harian anonim).                        |
| Ringkasan, Indikator & Siklus | [src/routes/admin.js](src/routes/admin.js), [src/lib/ownerSummary.js](src/lib/ownerSummary.js), [src/lib/indicators.js](src/lib/indicators.js), [src/lib/promotionChannels.js](src/lib/promotionChannels.js), [src/lib/occupancyCycles.js](src/lib/occupancyCycles.js), [src/lib/indicatorsCsv.js](src/lib/indicatorsCsv.js) | Ringkasan bulanan pemilik, indikator keterisian/trafik/chat 30 hari & topik chat belum terjawab, perbandingan saluran 2×28 hari, siklus hunian per kamar, serta ekspor CSV UTF-8 RFC 4180 tanpa PII. |
| Perawatan, Kamar, FAQ & Properti | [src/routes/admin.js](src/routes/admin.js), [src/lib/maintenance.js](src/lib/maintenance.js), [src/lib/roomCompleteness.js](src/lib/roomCompleteness.js), [src/property.js](src/property.js) | Catatan perawatan DB (`maintenance_logs`) anti-PII, transaksi kamar + `room_status_events` + soft aktif/nonaktif + kelengkapan data kamar, manajemen FAQ 15 topik, dan profil properti lengkap (`shared_facilities`, `official_data_from`). |
| Upload Foto, Sitemap & Open Graph | [src/lib/upload.js](src/lib/upload.js), [src/routes/sitemap.js](src/routes/sitemap.js), [src/lib/sitemap.js](src/lib/sitemap.js), [src/routes/share.js](src/routes/share.js), [src/lib/shareMeta.js](src/lib/shareMeta.js) | Validasi _magic bytes_, optimasi WebP via `sharp`, penyimpanan GCS/lokal, sitemap XML dinamis (`/sitemap.xml`), dan pratinjau OG + thumbnail. |

---

## 7. Application Workflow

1. **Siklus Request Standar:** Request masuk → `trust proxy` → `helmet` → `cors`
   → `express.json (100kb)` → `cookieParser` → global rate limit (`300/menit`) →
   router (`sitemap` / `share` / `public` / `auth` / `requireAdmin + admin`) →
   validasi Zod → query/transaksi PostgreSQL → respons `{ data: ... }`,
   `{ ok: true }`, XML (`application/xml; charset=utf-8`), atau CSV
   (`text/csv; charset=utf-8`).
2. **Alur Autentikasi:** Admin mengirim `{ email, password }` ke
   `POST /api/auth/login` (limit 5/15m) → verifikasi `bcryptjs` → set cookie
   `httpOnly` `admin_token` (`sameSite: 'none'` jika `COOKIE_SECURE=true`,
   selain itu `'lax'`) → pengecekan sesi via `GET /api/auth/me`.
3. **Alur Upload Foto:** Multer menampung hingga 10 file di memori →
   `checkImageSignature()` memverifikasi _magic bytes_ → `optimizeImageBuffer()`
   mengonversi/mengompres ke WebP → `storeUploadedFiles()` menulis ke GCS atau
   `UPLOAD_DIR` → transaksi `withTx()` mengunci baris kamar (`FOR UPDATE`) dan
   menetapkan cover awal → rollback file otomatis via `removeStored()` jika DB
   gagal.
4. **Alur Chatbot Hybrid:** `POST /api/chat` (limit 20/menit) → validasi pesan,
   riwayat, dan konteks kamar → analisis query dinamis PostgreSQL (termasuk
   pemisahan fasilitas bersama) + guardrail OOC/keluhan + pemanggilan RAG AI
   (`aiClient.js`) → respons
   `{ answer, intent, confidence, fallback, source_type, matched_rooms, whatsapp_url }`
   + pencatatan metadata anonim ke `chat_events` dan penyimpanan jawaban
   tersamar ke `chat_answers` (dipotong `≤ 2000` karakter, `confidence` dibatasi
   `0..1`/`null`, retensi 90 hari, gagal simpan tidak menggagalkan chat).

---

## 8. API Documentation

Konvensi respons: sukses mengembalikan `{ "data": ... }` atau `{ "ok": true }`;
error mengembalikan `{ "error": "pesan" }` (ditambah `details` untuk error
validasi `422`).

### Sistem, Aset Statis, Sitemap & Pratinjau Open Graph

| Method | Path                         | Auth   | Keterangan                                                                                                           | Handler                                        |
| ------ | ---------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `GET`  | `/health`                    | Publik | Mengecek koneksi DB (`SELECT 1`); `200 { ok: true }` atau `503 { ok: false }`                                        | [src/app.js](src/app.js)                       |
| `GET`  | `/uploads/*`                 | Publik | Menyajikan file foto lokal (`dotfiles: 'deny'`); hanya aktif jika `GCS_BUCKET_NAME` kosong                           | [src/app.js](src/app.js)                       |
| `GET`  | `/sitemap.xml`               | Publik | Sitemap XML dinamis (`application/xml; charset=utf-8`, `max-age=300`) dari halaman publik & kamar aktif terverifikasi | [src/routes/sitemap.js](src/routes/sitemap.js) |
| `GET`  | `/share` & `/share/image`    | Publik | Halaman meta Open Graph & thumbnail JPEG 800×600 untuk katalog utama                                                 | [src/routes/share.js](src/routes/share.js)     |
| `GET`  | `/share/kamar/:code(/image)` | Publik | Halaman meta Open Graph & thumbnail JPEG 800×600 per kamar                                                           | [src/routes/share.js](src/routes/share.js)     |

### API Publik (`/api`)

| Method | Path                  | Auth                       | Request (Query / Body)                                                              | Response                                                                                 | Handler                                      |
| ------ | --------------------- | -------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| `GET`  | `/api/rooms`          | Publik                     | Query: `status?`, `ac?` (`true\|false`), `min_price?`, `max_price?`                 | `200 { data: Room[] }` (aktif & `verified`, termasuk `available_from` efektif)           | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/rooms/popular`  | Publik                     | —                                                                                   | `200 { data: Room[], state, meta, message }` (maks 3 kamar klik WA 30 hari WIB non-demo) | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/faqs`           | Publik                     | —                                                                                   | `200 { data: PublicFaq[] }` (hanya `verified` & `active`, urutan 15 topik baku)          | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/rooms/:code`    | Publik                     | Param: `code` (_case-insensitive_)                                                  | `200 { data: Room & { whatsapp_url } }`; `404` jika tidak ditemukan                      | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/property`       | Publik                     | —                                                                                   | `200 { data: PublicProperty \| null }` (termasuk `gender`, `electricity_included`, `shared_facilities`) | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/events`         | Opsional (`optionalAdmin`) | Limit 60/m. `{ room_code, event_type: 'room_view'\|'wa_click', source? }`           | `201 { ok: true }`; `404` jika kamar tidak ada                                           | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/visits`         | Opsional (`optionalAdmin`) | Limit 120/m. `{ source?, page?, filters? }`                                         | `201 { ok: true }` (counter harian WIB anonim; sesi admin dilewati)                      | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/chat`           | Publik                     | Limit 20/m. `{ message, session_id?, history?, context? }`                          | `200 { data: { answer, intent, confidence, fallback, source_type, matched_rooms, whatsapp_url } }` | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/price-options`  | Publik                     | Limit 60/m                                                                          | `200 { data: PriceOptions }` (opsi wilayah & fitur AI + wilayah bawaan dari DB)          | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/predict-price`  | Publik                     | Limit 30/m. Payload fitur & wilayah kamar                                           | `200 { data: PricePrediction }`                                                          | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/internal/rooms` | Opsional `X-Internal-Key`  | Header `X-Internal-Key` (jika `AI_INTERNAL_KEY` disetel)                            | `200 { data: { is_dummy, property, rooms } }` untuk konsumsi layanan AI                  | [src/routes/public.js](src/routes/public.js) |

### Autentikasi Admin (`/api/auth`)

| Method | Path               | Auth   | Request Body                       | Response                                                                   | Handler                                  |
| ------ | ------------------ | ------ | ---------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `POST` | `/api/auth/login`  | Publik | Limit 5/15m. `{ email, password }` | `200 { data: { id, email } }` + set cookie `admin_token`; `401` jika salah | [src/routes/auth.js](src/routes/auth.js) |
| `POST` | `/api/auth/logout` | Publik | —                                  | `200 { ok: true }` + hapus cookie `admin_token`                            | [src/routes/auth.js](src/routes/auth.js) |
| `GET`  | `/api/auth/me`     | Admin  | —                                  | `200 { data: { id, email } }`; `401` jika belum login                      | [src/routes/auth.js](src/routes/auth.js) |

### API Admin (`/api/admin`)

_(Seluruh endpoint di bawah ini wajib autentikasi `requireAdmin`.)_

| Method   | Path                                   | Request (Params / Query / Body)                                                                                                      | Response                                                                                                               | Handler                                    |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `GET`    | `/api/admin/summary`                   | —                                                                                                                                    | `200 { data, unconfirmed_rooms, overdue_available_rooms, wa_clicks_30d, faq_draft_count, pending_maintenance, incomplete_rooms }` | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/owner-summary`             | Query: `bulan?` (`YYYY-MM`, default bulan berjalan WIB)                                                                              | `200 { data: OwnerSummary }` (kamar, perpindahan, kosong terlama, trafik, chat & topik belum terjawab, perawatan, saran, status uji coba/resmi) | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/indicators`                | Query: `rumah?`, `ac?`, `periode?`                                                                                                   | `200 { data: { filter, occupancy, traffic, chat, promotion_channels } }` (tren keterisian, trafik & chat 30 hari + topik belum terjawab, perbandingan saluran 2×28h) | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/indicators/occupancy-cycles` | —                                                                                                                                  | `200 { data: OccupancyCycles }` (siklus hunian per kamar, median kosong, kekosongan berjalan, perawatan berulang)      | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/indicators/export`         | Query wajib: `jenis=status\|harian`                                                                                                  | `200 text/csv; charset=utf-8` (unduhan file CSV RFC 4180 tanpa PII)                                                    | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/chat-answers`              | —                                                                                                                                    | `200 { data: ChatAnswer[], meta }` (maks 50 riwayat jawaban chatbot tersamar terbaru; retensi otomatis 90 hari, `no-store`) | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/facilities`                | —                                                                                                                                    | `200 { data: Facility[] }` (hanya fasilitas kamar dengan `scope = 'room'`)                                             | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/rooms`                     | —                                                                                                                                    | `200 { data: AdminRoom[] }` (termasuk draft, nonaktif, & `available_from`)                                             | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/rooms`                     | `{ code, room_type, house, price_monthly, has_ac?, size_m2?, description?, status?, available_from?, verification_status?, facility_ids? }` | `201 { data: AdminRoom }`; `422` duplikat kode / tanggal atau fasilitas tidak valid                                    | [src/routes/admin.js](src/routes/admin.js) |
| `PUT`    | `/api/admin/rooms/:id`                 | Param `id`; body parsial field kamar (min. 1 field, termasuk `available_from`)                                                       | `200 { data: AdminRoom }` + pencatatan perubahan ke `room_status_events`                                               | [src/routes/admin.js](src/routes/admin.js) |
| `DELETE` | `/api/admin/rooms/:id`                 | Param `id`                                                                                                                           | `200 { ok: true }` (menghapus kamar & file foto)                                                                       | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/rooms/:id/active`          | Param `id`; `{ is_active: boolean }`                                                                                                 | `200 { data: AdminRoom }` (soft aktif/nonaktif kamar + pencatatan `room_status_events`)                                | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/rooms/:id/status`          | Param `id`; `{ status: 'available'\|'occupied'\|'unconfirmed', available_from? }`                                                    | `200 { data: AdminRoom }` + pencatatan `room_status_events`                                                            | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/rooms/:id/photos`          | Multipart `photos` (1–10 gambar, maks 5 MB, JPG/PNG/WEBP → otomatis WebP)                                                            | `201 { data: [{ id, url, is_cover, sort_order }] }`                                                                    | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/rooms/:id/photos/:photoId` | `{ is_cover?: true, sort_order?: int }` (min. 1 field)                                                                               | `200 { data: AdminRoom }`                                                                                              | [src/routes/admin.js](src/routes/admin.js) |
| `DELETE` | `/api/admin/rooms/:id/photos/:photoId` | Params `id`, `photoId`                                                                                                               | `200 { data: AdminRoom }` (otomatis mempromosikan cover baru jika cover dihapus)                                       | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/property`                  | —                                                                                                                                    | `200 { data: FullProperty \| null }`                                                                                   | [src/routes/admin.js](src/routes/admin.js) |
| `PUT`    | `/api/admin/property`                  | `{ name, address, maps_url?, latitude?, longitude?, whatsapp_number?, wa_message_template?, gender?, electricity_included?, shared_facilities?, official_data_from? }` | `200 { data: FullProperty }` (upsert singleton `id = 1`; menolak `official_data_from` masa depan WIB)                  | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/faqs`                      | —                                                                                                                                    | `200 { data: AdminFaq[] }` (semua entri termasuk draft & nonaktif)                                                     | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/faqs`                      | `{ topic, question, answer, status?, active?, source_note? }`                                                                        | `201 { data: AdminFaq }` (default `status: 'draft'`, `active: true`)                                                   | [src/routes/admin.js](src/routes/admin.js) |
| `PUT`    | `/api/admin/faqs/:id`                  | Param `id`; body parsial entri FAQ                                                                                                   | `200 { data: AdminFaq }`                                                                                               | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/faqs/:id/status`           | Param `id`; `{ status?: 'draft'\|'verified', active?: boolean }`                                                                     | `200 { data: AdminFaq }`                                                                                               | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/maintenance`               | Query: `status?` (`reported\|in_progress\|done\|belum-selesai`), `lokasi?`                                                           | `200 { data: MaintenanceLog[] }` (maks 500 catatan perawatan DB terbaru, `no-store`)                                   | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/maintenance`               | `{ location, category, note, reported_day }` (anti-PII, maks 200 karakter, tanpa biaya)                                              | `201 { data: MaintenanceLog }`; `422` bila mengandung kontak pribadi / lokasi tak dikenal / tanggal masa depan         | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/maintenance/:id/status`    | Param `id`; `{ status: 'reported'\|'in_progress'\|'done', done_day? }`                                                               | `200 { data: MaintenanceLog }` (`done_day` wajib saat `done`, otomatis kosong saat belum selesai)                      | [src/routes/admin.js](src/routes/admin.js) |

---

## 9. Database Structure, Migrasi & Seed

Skema awal didefinisikan di [db/schema.sql](db/schema.sql) (idempoten + seed 9
fasilitas awal), lalu diperluas secara inkremental melalui berkas migrasi di
[db/migrations/](db/migrations/) dan pengisian data non-destruktif di
[db/seeds/](db/seeds/).

> [!IMPORTANT]
> **Aturan Migrasi Database:** Setiap berkas migrasi di `db/migrations` **wajib
> dijalankan ke database terlebih dahulu sebelum merge PR backend (`kost-umik-be`)
> yang membutuhkannya**. Workflow CI/CD tidak menjalankan migrasi secara
> otomatis; melakukan merge/deploy backend sebelum migrasi diterapkan akan
> menyebabkan endpoint yang mengakses kolom/tabel baru mengembalikan HTTP `500`.
> Gunakan `npm run db:status` untuk memeriksa berkas migrasi/seed yang belum
> tercatat di `schema_migrations`.

### Daftar Migrasi Inkremental (`db/migrations/`)

| Berkas Migrasi                                                                                       | Terkait PR | Perubahan Skema (Aditif & Idempoten)                                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [001_group2_available_from_faq_profile.sql](db/migrations/001_group2_available_from_faq_profile.sql) | PR `#4`      | Kolom `rooms.available_from`, indeks `room_events_wa_click_30d_idx`, tabel `faq_entries`, kolom `property_settings` (`gender`, `electricity_included`, `shared_facilities`) |
| [002_group3_summary_and_tracking.sql](db/migrations/002_group3_summary_and_tracking.sql)             | PR `#5`–`#6` | Kolom `property_settings.official_data_from`, tabel `room_status_events`, kolom `room_events.source`, tabel `catalog_daily_metrics`, tabel `chat_events`   |
| [003_maintenance_logs.sql](db/migrations/003_maintenance_logs.sql)                                   | PR `#10`     | Tabel `maintenance_logs` (catatan perawatan kamar & area bersama tanpa PII/biaya + constraint `done_day`) dan indeks `idx_maintenance_logs_status_day`, `idx_maintenance_logs_location_day` |
| [004_chat_answers.sql](db/migrations/004_chat_answers.sql)                                           | PR `#13`     | Tabel `chat_answers` (riwayat jawaban chatbot tersamar, `intent`, `source_type`, `is_fallback`, `confidence`, `day_wib`, `created_at`, retensi otomatis 90 hari; nol pertanyaan/identitas pengunjung) dan indeks `idx_chat_answers_created_at`, `idx_chat_answers_day_wib` |
| [005_shared_facilities_scope.sql](db/migrations/005_shared_facilities_scope.sql)                     | PR `#16`     | Kolom `facilities.scope` (`'room' \| 'shared'`), penandaan fasilitas bersama menjadi `scope = 'shared'`, serta pengisian `property_settings.shared_facilities` (bila kosong) tanpa menghapus data lama |
| [006_schema_migrations.sql](db/migrations/006_schema_migrations.sql)                                 | PR `#19`     | Tabel `schema_migrations` (`version`, `kind`, `filename`, `notes`, `applied_at`) beserta pencatatan migrasi `001`–`006` dan seed `001`–`003` yang sudah dijalankan ke produksi |

### Daftar Seed Data (`db/seeds/`)

| Berkas Seed                                                                               | Terkait PR | Tujuan (Non-destruktif & Idempoten)                                                                                                      |
| ----------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [001_faq_from_ai_kb_draft.sql](db/seeds/001_faq_from_ai_kb_draft.sql)                     | PR `#14`   | Mengisi 19 entri awal `faq_entries` (15 topik baku) berstatus `draft` dari basis pengetahuan chatbot (`kost-umik-susi-ai`)               |
| [002_faq_sync_verified_reference.sql](db/seeds/002_faq_sync_verified_reference.sql)       | PR `#15`   | Menyelaraskan 19 entri FAQ menjadi `verified` sesuai FAQ terverifikasi web acuan (termasuk pembayaran masuk tengah bulan) tanpa hapus baris |
| [003_room_photos_from_reference.sql](db/seeds/003_room_photos_from_reference.sql)         | PR `#17`   | Mendaftarkan 20 foto sampul WebP kamar `A-1`–`A-4` dan `B-1`–`B-16` di `room_photos` (`sort_order = 0`, `is_cover = true`) dari bucket GCS |

> [!NOTE]
> **Status Data Katalog Produksi:** Katalog aktif saat ini terdiri dari **20
> kamar terverifikasi (`A-1`–`A-4` dan `B-1`–`B-16`)** beserta foto sampul WebP
> di bucket `gs://kost-umik-photos-umik-susi-kel/rooms/`. Kamar lama kode
> `C`/`D` dinonaktifkan (`is_active = false`) tanpa menghapus riwayat database.

```mermaid
erDiagram
  rooms ||--o{ room_facilities : "memiliki"
  facilities ||--o{ room_facilities : "dipakai"
  rooms ||--o{ room_photos : "memiliki"
  rooms ||--o{ room_events : "mencatat"
  rooms ||--o{ room_status_events : "riwayat_status"

  rooms {
    int id PK
    text code UK
    text room_type
    text house
    int price_monthly
    boolean has_ac
    numeric size_m2
    text status
    date available_from
    boolean is_active
    text verification_status
  }
  facilities {
    int id PK
    text name UK
    text icon
    text scope
  }
  room_photos {
    int id PK
    int room_id FK
    text storage_path
    int sort_order
    boolean is_cover
  }
  room_events {
    bigint id PK
    int room_id FK
    text event_type
    text source
    boolean is_demo
  }
  room_status_events {
    bigint id PK
    int room_id FK
    text room_code
    text kind
    text from_value
    text to_value
    boolean is_demo
  }
  catalog_daily_metrics {
    date day_wib PK
    text metric PK
    int count
  }
  chat_events {
    bigint id PK
    date day_wib
    text intent
    text source_type
    boolean is_fallback
    int matched_rooms_count
  }
  chat_answers {
    bigint id PK
    text answer_text
    text intent
    text source_type
    boolean is_fallback
    real confidence
    date day_wib
    timestamptz created_at
  }
  faq_entries {
    int id PK
    text topic
    text question
    text answer
    text status
    boolean active
  }
  maintenance_logs {
    int id PK
    text location
    text category
    text note
    date reported_day
    text status
    date done_day
  }
  admins {
    int id PK
    text email UK
    text password_hash
  }
  property_settings {
    int id PK
    text name
    text address
    text whatsapp_number
    text gender
    text electricity_included
    date official_data_from
  }
  schema_migrations {
    text version PK
    text kind
    text filename
    timestamptz applied_at
  }
```

- **Constraint & Index Penting:**
  - `one_cover_per_room`: partial unique index pada
    `room_photos (room_id) WHERE is_cover` (maksimal 1 foto sampul per kamar).
  - `facilities.scope`: `CHECK (scope IN ('room', 'shared'))` memisahkan
    fasilitas khusus kamar dari fasilitas bersama.
  - `room_events_wa_click_30d_idx` & `room_events_type_time_source_idx`: indeks
    agregasi klik WhatsApp 30 hari WIB & atribusi sumber promosi.
  - `faq_entries_public_idx`: indeks query FAQ publik (`active`, `status`,
    `topic`, `id`).
  - `room_status_events_room_time_idx` & `room_status_events_time_idx`: indeks
    riwayat status kamar.
  - `idx_chat_answers_created_at` & `idx_chat_answers_day_wib`: indeks riwayat
    jawaban chatbot tersamar & pembersihan retensi 90 hari.
  - `idx_maintenance_logs_status_day`, `idx_maintenance_logs_location_day` &
    `maintenance_logs_done_day_chk`: indeks dan validasi status/tanggal selesai
    catatan perawatan.
  - `schema_migrations`: pencatatan migrasi dan seed yang sudah diterapkan
    (`kind IN ('migration', 'seed')`).
  - `property_settings`: singleton dengan
    `id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1)`.

---

## 10. Configuration & Environment

Seluruh variabel yang dibaca di [src/config.js](src/config.js) dan
[Dockerfile](Dockerfile) (template di [.env.example](.env.example)):

| Variabel                            | Wajib                                                 | Default                                  | Fungsi                                                                         |
| ----------------------------------- | ----------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| `PORT`                              | Tidak                                                 | `3000` (`8080` di Docker)                | Port listen HTTP server                                                        |
| `NODE_ENV`                          | Tidak                                                 | `production` (di Docker)                 | Mode environment Node.js                                                       |
| `DATABASE_URL`                      | Kondisional (jika `CLOUD_SQL_CONNECTION_NAME` kosong) | `""`                                     | Connection string PostgreSQL                                                   |
| `PGSSL`                             | Tidak                                                 | `false`                                  | Set `'true'` untuk SSL (`rejectUnauthorized: false`) pada `DATABASE_URL`       |
| `CLOUD_SQL_CONNECTION_NAME`         | Kondisional                                           | `""`                                     | Nama koneksi instance Cloud SQL (`/cloudsql/<name>`)                           |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Kondisional (wajib jika pakai Cloud SQL socket)       | `""`                                     | Kredensial & nama database Cloud SQL                                           |
| `JWT_SECRET`                        | **Ya**                                                | — _(error saat startup jika kosong)_     | Secret untuk menandatangani token JWT `admin_token`                            |
| `CORS_ORIGIN`                       | Tidak                                                 | `http://localhost:5173`                  | Origin frontend yang diizinkan (bisa dipisah koma)                             |
| `COOKIE_SECURE`                     | Tidak                                                 | `false`                                  | Set `'true'` di HTTPS produksi (`secure: true`, `sameSite: 'none'`)            |
| `GCS_BUCKET_NAME`                   | Tidak                                                 | `""`                                     | Nama bucket GCS untuk upload foto; jika kosong memakai disk lokal              |
| `GCS_PUBLIC_BASE_URL`               | Tidak                                                 | `""`                                     | Base URL publik/CDN opsional untuk objek GCS                                   |
| `UPLOAD_DIR`                        | Tidak                                                 | `uploads`                                | Direktori lokal penyimpanan foto saat `GCS_BUCKET_NAME` kosong                 |
| `PUBLIC_BASE_URL`                   | Tidak                                                 | `""`                                     | Prefix origin publik untuk membangun URL `/uploads/<file>`                     |
| `PUBLIC_WEB_URL`                    | Tidak                                                 | Origin non-localhost dari `CORS_ORIGIN`  | Base URL web publik untuk canonical link pada `/share/*` & `/sitemap.xml`      |
| `FASTAPI_URL` (atau `AI_API_URL`)   | Tidak                                                 | `""`                                     | Base URL layanan AI (FastAPI / HF Space); jika kosong, chat hanya pakai DB/fallback |
| `AI_INTERNAL_KEY`                   | Tidak                                                 | `""`                                     | Kunci opsional header `X-Internal-Key` untuk layanan AI & `/api/internal/rooms` |
| `CHAT_TIMEOUT_MS`                   | Tidak                                                 | `8000`                                   | Batas waktu (ms) request chatbot ke layanan AI                                 |
| `AI_TIMEOUT_MS`                     | Tidak                                                 | `12000` (atau `CHAT_TIMEOUT_MS`)         | Batas waktu (ms) request AI (opsi/prediksi harga)                              |

---

## 11. Installation & Setup

```bash
# 1. Instal dependensi
npm install

# 2. Salin & isi variabel environment
cp .env.example .env

# 3. Terapkan skema dasar database & seed fasilitas awal
npm run db:schema

# 4. Jalankan seluruh migrasi tambahan secara berurutan
psql "$DATABASE_URL" -f db/migrations/001_group2_available_from_faq_profile.sql
psql "$DATABASE_URL" -f db/migrations/002_group3_summary_and_tracking.sql
psql "$DATABASE_URL" -f db/migrations/003_maintenance_logs.sql
psql "$DATABASE_URL" -f db/migrations/004_chat_answers.sql
psql "$DATABASE_URL" -f db/migrations/005_shared_facilities_scope.sql
psql "$DATABASE_URL" -f db/migrations/006_schema_migrations.sql

# (Opsional) Seed data FAQ & foto kamar sesuai kebutuhan lingkungan
# psql "$DATABASE_URL" -f db/seeds/001_faq_from_ai_kb_draft.sql
# psql "$DATABASE_URL" -f db/seeds/002_faq_sync_verified_reference.sql
# psql "$DATABASE_URL" -f db/seeds/003_room_photos_from_reference.sql

# 5. Periksa status migrasi & seed terhadap tabel schema_migrations (baca-saja)
npm run db:status

# 6. Buat atau perbarui akun admin (password minimal 8 karakter)
npm run admin:create -- admin@example.com PasswordMinimal8Karakter
```

---

## 12. Running & Testing

```bash
# Mode pengembangan (auto-reload dengan node --watch)
npm run dev

# Mode produksi
npm start

# Menjalankan seluruh unit test (82 test dengan Node built-in test runner)
# Pastikan .env tersedia, atau isi JWT_SECRET & DATABASE_URL sementara di shell
npm test

# Memeriksa migrasi/seed yang belum tercatat di schema_migrations (baca-saja)
npm run db:status
npm run db:status -- --migrations-only
npm run db:status -- --json --fail-on-pending

# Build & jalankan container Docker
docker build -t kost-umik-api .
docker run -p 8080:8080 --env-file .env kost-umik-api
```

Pada GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)),
setiap push dan pull request ke `main` otomatis menjalankan:
1. Pemeriksaan sintaks seluruh berkas JS di `src/` dan `scripts/` (`node --check`).
2. Seluruh unit test menggunakan `npm test` (`node --test`).

---

## 13. Important Files & Entry Points

- [src/server.js](src/server.js) — Entry point utama (`main` di `package.json` &
  `CMD` di `Dockerfile`).
- [src/app.js](src/app.js) — Factory aplikasi Express, middleware keamanan,
  `/health`, `/uploads`, `/sitemap.xml`, `/share`, dan mounting rute.
- [src/config.js](src/config.js) — Parsing `.env` & validasi fail-fast.
- [src/db.js](src/db.js) — Pool PostgreSQL & helper transaksi `withTx`.
- [src/routes/public.js](src/routes/public.js),
  [src/routes/auth.js](src/routes/auth.js),
  [src/routes/admin.js](src/routes/admin.js),
  [src/routes/share.js](src/routes/share.js),
  [src/routes/sitemap.js](src/routes/sitemap.js) — Seluruh handler endpoint API,
  sitemap dinamis, dan Open Graph.
- [src/lib/](src/lib/) — Helper domain & 82 unit test (`*.test.js`).
- [db/schema.sql](db/schema.sql), [db/migrations/](db/migrations/), &
  [db/seeds/](db/seeds/) — Skema dasar, migrasi inkremental `001`–`006`, dan
  seed `001`–`003` PostgreSQL.
- [scripts/check-migrations.js](scripts/check-migrations.js) &
  [scripts/create-admin.js](scripts/create-admin.js) — CLI pengecekan status
  migrasi (`npm run db:status`) dan pembuatan akun admin.

---

## 14. Known Limitations & Technical Notes

1. **Migrasi Database Dijalankan Manual Sebelum Merge PR BE:**
   Berkas di `db/migrations/` bersifat aditif/idempoten dan tidak dijalankan
   otomatis oleh CI/CD. Selalu jalankan migrasi ke database target sebelum
   merge PR backend yang membutuhkannya, lalu verifikasi daftar berkas yang
   belum berjalan menggunakan `npm run db:status`.
2. **Backup Otomatis Cloud SQL Perlu Diaktifkan:**
   Berdasarkan pemeriksaan konfigurasi instance Cloud SQL produksi
   `kost-umik-db` (proyek GCP `umik-susi-kel`, PostgreSQL 16, `asia-southeast2`),
   fitur backup otomatis saat ini berstatus **nonaktif**
   (`backupConfiguration.enabled: false`). Pemilik proyek GCP disarankan segera
   mengaktifkan backup otomatis harian beserta _point-in-time recovery_ agar
   data katalog, FAQ, dan catatan operasional terlindungi.
3. **Endpoint yang Belum Tersedia:**
   - Belum ada endpoint `/api/admin/users` (yang direferensikan oleh helper di
     `kost-umik-susi-fe/src/api/auth.js`).
   - _(Status `rooms.is_active` sudah dapat diubah melalui
     `PATCH /api/admin/rooms/:id/active` sejak PR `#11`.)_
4. **Catatan Teknis Operasional:**
   - `package.json` mencantumkan `"node": ">=22"`, sedangkan
     [Dockerfile](Dockerfile) dan CI memakai Node `26`.
   - Pada `POST /api/admin/rooms/:id/photos`, file diunggah ke GCS/disk terlebih
     dahulu sebelum pengecekan keberadaan kamar di DB (dimitigasi dengan
     pembersihan `removeStored()` di blok `catch`).
