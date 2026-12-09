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
  - [Sistem & Aset Statis](#sistem--aset-statis)
  - [API Publik (`/api`)](#api-publik-api)
  - [Autentikasi Admin (`/api/auth`)](#autentikasi-admin-apiauth)
  - [API Admin (`/api/admin`)](#api-admin-apiadmin)
- [9. Database Structure](#9-database-structure)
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
    `verification_status = 'verified'`), filter kamar, detail kamar dengan
    tautan WhatsApp otomatis, informasi properti, serta daftar kamar populer.
  - Mencatat _event_ interaksi publik (`room_view`, `wa_click`) dengan penandaan
    otomatis traffic demo admin (`is_demo`).
  - Menyediakan proxy chatbot `POST /api/chat` ke layanan AI FastAPI beserta
    _fallback_ FAQ statis + WhatsApp.
  - Menyediakan autentikasi JWT berbasis cookie `httpOnly` dan CRUD admin
    terlindungi untuk kamar, status cepat, foto multi-backend (disk lokal atau
    Google Cloud Storage), dan pengaturan properti.
- **Target Pengguna:**
  1. **Calon Penghuni (Publik):** Mengakses katalog, detail kamar, kontak
     WhatsApp, dan chatbot melalui frontend.
  2. **Pengelola / Admin Kost:** Login untuk mengelola data kamar (termasuk
     draft), status ketersediaan, foto sampul/urutan, dan profil properti.

### Hubungan Antar-Project (Cross-Project Relationship)

Di dalam workspace `asah-capstone/`, project ini berada di tengah arsitektur
**3-repo terpisah** Tim A26-CS214:

| Project                                            | Peran                                                            | Hubungan dengan `kost-umik-be`                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`../kost-umik-susi-fe/`](../kost-umik-susi-fe/)   | Frontend SPA (React 19 + Vite 8)                                 | Memanggil `/api/rooms`, `/api/rooms/:code`, `/api/property`, `/api/events`, dan `/api/auth/*` dengan CORS (`CORS_ORIGIN`) dan cookie `admin_token`. _(Catatan: `src/api/auth.js` di FE juga mengekspor helper `/api/admin/users` yang belum diimplementasikan di BE.)_                                                                                                          |
| [`../kost-umik-susi-ai/`](../kost-umik-susi-ai/)   | Layanan AI FastAPI (RAG Chatbot, Intent, Harga, Clustering)      | Dipanggil server-to-server oleh `POST /api/chat` melalui `FASTAPI_URL`. **Catatan ketidakcocokan kontrak:** BE memanggil `POST {FASTAPI_URL}/chat` dengan payload `{ message, rooms, property }` dan mengharapkan `{ answer: string }`, sedangkan `kost-umik-susi-ai` saat ini mengekspos `POST /api/v1/chat` dengan envelope `{ success, data: { reply, ... }, error, meta }`. |
| [`../asah-capstone-kost/`](../asah-capstone-kost/) | Implementasi referensi terpadu (Next.js + Firestore + Vertex AI) | **Independen** — tidak ada ketergantungan kode atau runtime dengan repo ini.                                                                                                                                                                                                                                                                                                    |

---

## 2. Key Features

1. **Katalog Publik & Filter ([src/routes/public.js](src/routes/public.js)):**
   Menyajikan kamar aktif terverifikasi dengan filter `status`, `ac`,
   `min_price`, `max_price`, serta lookup `:code` _case-insensitive_ dengan
   `whatsapp_url` dinamis dari `wa_message_template`.
2. **Kamar Populer (`GET /api/rooms/popular`):** Mengambil maksimal 5 kamar
   terverifikasi berdasarkan tabel `popularity_reference`
   (`metric = 'best_seller'`).
3. **Pelacakan Event (`POST /api/events`):** Menyimpan `room_view` dan
   `wa_click` ke `room_events`; middleware `optionalAdmin` menandai
   `is_demo = true` jika dipicu oleh sesi admin.
4. **Proxy Chatbot AI + Fallback (`POST /api/chat`):** Mengirim maksimal 100
   kamar terverifikasi + info properti ke `{FASTAPI_URL}/chat` dengan timeout
   `AbortController` (`CHAT_TIMEOUT_MS`); jika gagal/timeout/belum disetel,
   tetap mengembalikan HTTP `200` berisi FAQ statis dan `whatsapp_url`
   (`fallback: true`).
5. **Autentikasi Admin ([src/routes/auth.js](src/routes/auth.js),
   [src/middleware/auth.js](src/middleware/auth.js)):** Verifikasi `bcryptjs`,
   JWT 8 jam dalam cookie `httpOnly` (`admin_token`), dan _rate limiter_ login
   (5 percobaan / 15 menit).
6. **Dashboard & CRUD Kamar Admin
   ([src/routes/admin.js](src/routes/admin.js)):** Ringkasan jumlah kamar +
   daftar `unconfirmed`, CRUD kamar transaksional beserta sinkronisasi
   `room_facilities`, dan update status cepat
   (`PATCH /api/admin/rooms/:id/status`).
7. **Upload Foto Dual-Backend ([src/lib/upload.js](src/lib/upload.js)):**
   Mendukung 1–10 file per upload (maks 5 MB/file, JPG/PNG/WEBP) dengan validasi
   _magic bytes_ di sisi server. Otomatis menyimpan ke **Google Cloud Storage**
   (`rooms/<uuid>.<ext>`) bila `GCS_BUCKET_NAME` disetel, atau ke disk lokal
   (`UPLOAD_DIR`) bila kosong, lengkap dengan manajemen cover dan rollback file
   jika transaksi DB gagal.
8. **Pengaturan Properti ([src/property.js](src/property.js)):** CRUD singleton
   (`id = 1`) untuk nama, alamat, koordinat peta, nomor WhatsApp
   (`^62\d{8,13}$`), dan template pesan.
9. **Kesiapan Cloud Run & Cloud SQL ([src/db.js](src/db.js),
   [Dockerfile](Dockerfile)):** Mendukung `DATABASE_URL` (dengan opsi
   `PGSSL=true`) maupun koneksi Unix socket Cloud SQL
   (`/cloudsql/<CLOUD_SQL_CONNECTION_NAME>`), serta `GET /health` yang mengecek
   `SELECT 1`.

---

## 3. Technology Stack

| Kategori         | Paket / Teknologi                                                                   | Versi (`package.json` / `Dockerfile`)                      | Fungsi                                                          |
| ---------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------- |
| Runtime          | Node.js (ESM)                                                                       | `>=22` (`node:26-alpine` di Docker)                        | Eksekusi server HTTP                                            |
| Web Framework    | `express`                                                                           | `^5.1.0`                                                   | Routing & error forwarding async native                         |
| Database         | PostgreSQL (`pg`)                                                                   | `^8.13.0`                                                  | Pool koneksi & transaksi SQL                                    |
| Validasi         | `zod`                                                                               | `^4.6.7`                                                   | Validasi request body, query, dan params                        |
| Keamanan & Auth  | `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit` | `^9.0.2`, `^2.4.3`, `^1.4.7`, `^8.0.0`, `^2.8.5`, `^7.4.0` | JWT cookie, hash password, header keamanan, CORS, rate limiting |
| Upload & Storage | `multer`, `@google-cloud/storage`                                                   | `^2.0.0`, `^9.0.0`                                         | Upload multipart memori & penyimpanan GCS/lokal                 |
| Konfigurasi      | `dotenv`                                                                            | `^16.4.5`                                                  | Memuat `.env` saat startup                                      |

---

## 4. System Architecture

Aplikasi menggunakan arsitektur Express 5 berlapis ringan (_flat modular
layout_) tanpa pemisahan direktori `controllers/` dan `services/` secara
terpisah.

```mermaid
flowchart LR
  FE["kost-umik-susi-fe / Klien HTTP"] -->|"CORS + Cookie admin_token"| MW["Express 5 Middleware (helmet, cors, json 100kb, rateLimit 300/m)"]
  MW --> Health["GET /health"]
  MW --> Uploads["GET /uploads/* (hanya jika GCS_BUCKET_NAME kosong)"]
  MW --> Pub["/api (src/routes/public.js)"]
  MW --> Auth["/api/auth (src/routes/auth.js)"]
  MW --> Adm["/api/admin + requireAdmin (src/routes/admin.js)"]
  Pub --> DB["PostgreSQL Pool (src/db.js)"]
  Auth --> DB
  Adm --> DB
  Adm --> Storage["Upload Storage (GCS atau Disk Lokal)"]
  Pub -->|"POST /chat (timeout CHAT_TIMEOUT_MS)"| AI["kost-umik-susi-ai / Fallback FAQ"]
```

---

## 5. Project Directory Structure

| Path                                               | Tipe      | Fungsi                                                                                                            |
| -------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------- |
| [package.json](package.json)                       | File      | Metadata `kost-umik-api`, skrip CLI, dan daftar dependensi                                                        |
| [Dockerfile](Dockerfile)                           | File      | Image produksi `node:26-alpine` (port `8080`, `npm ci --omit=dev`)                                                |
| [.env.example](.env.example)                       | File      | Template variabel environment lokal & Google Cloud                                                                |
| [db/schema.sql](db/schema.sql)                     | File      | Skema DDL PostgreSQL idempoten + seed 9 fasilitas awal                                                            |
| [scripts/create-admin.js](scripts/create-admin.js) | File      | Utilitas CLI untuk membuat/memperbarui akun admin (`bcrypt` cost 12)                                              |
| [src/server.js](src/server.js)                     | File      | Entry point server HTTP (`0.0.0.0:PORT`) & _graceful shutdown_                                                    |
| [src/app.js](src/app.js)                           | File      | Perakitan aplikasi Express, middleware global, `/health`, `/uploads`, dan mounting rute                           |
| [src/config.js](src/config.js)                     | File      | Pembacaan `.env` & validasi wajib saat startup                                                                    |
| [src/db.js](src/db.js)                             | File      | Konfigurasi `pg.Pool` (Cloud SQL socket / `DATABASE_URL`), `query()`, dan `withTx()`                              |
| [src/errors.js](src/errors.js)                     | File      | Kelas `HttpError` untuk error HTTP terkontrol                                                                     |
| [src/rooms.js](src/rooms.js)                       | File      | Query `ROOM_SELECT` (agregasi JSON fasilitas & foto), `fileUrl()`, dan `mapRoom()`                                |
| [src/property.js](src/property.js)                 | File      | Helper `getProperty()`, `toPublicProperty()`, dan `buildWaUrl()`                                                  |
| [src/lib/upload.js](src/lib/upload.js)             | File      | Konfigurasi Multer, cek _magic bytes_, penyimpanan & penghapusan GCS/lokal                                        |
| [src/middleware/auth.js](src/middleware/auth.js)   | File      | Cookie `admin_token`, `requireAdmin`, dan `optionalAdmin`                                                         |
| [src/middleware/error.js](src/middleware/error.js) | File      | Handler `notFound` (404) dan `errorHandler` (Zod, `HttpError`, Multer, JSON, 500)                                 |
| [src/routes/](src/routes/)                         | Direktori | Router Express: [public.js](src/routes/public.js), [auth.js](src/routes/auth.js), [admin.js](src/routes/admin.js) |

---

## 6. Module & Feature Mapping

| Modul / Fitur           | Lokasi File                                                                                                                                    | Tanggung Jawab & Alur                                                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Bootstrap & Konfigurasi | [src/server.js](src/server.js), [src/app.js](src/app.js), [src/config.js](src/config.js)                                                       | Memvalidasi `JWT_SECRET` dan konfigurasi DB saat startup, mengaktifkan middleware keamanan, dan menangani `SIGINT`/`SIGTERM`.                 |
| Akses Database          | [src/db.js](src/db.js), [db/schema.sql](db/schema.sql)                                                                                         | Mengelola `pg.Pool` dan wrapper transaksi `withTx(fn)` dengan `COMMIT`/`ROLLBACK` otomatis.                                                   |
| Katalog & Detail Publik | [src/routes/public.js](src/routes/public.js), [src/rooms.js](src/rooms.js), [src/property.js](src/property.js)                                 | Mengambil kamar terverifikasi aktif dengan `ROOM_SELECT`, memetakan URL foto via `fileUrl()`, dan menyusun `whatsapp_url` via `buildWaUrl()`. |
| Proxy Chatbot           | [src/routes/public.js](src/routes/public.js), [src/config.js](src/config.js)                                                                   | Mengambil kamar terverifikasi & profil properti, memanggil `{FASTAPI_URL}/chat`, dan fallback ke FAQ statis bila layanan AI tidak tersedia.   |
| Pelacakan Event         | [src/routes/public.js](src/routes/public.js), [src/middleware/auth.js](src/middleware/auth.js)                                                 | `POST /api/events` memakai `optionalAdmin` agar aktivitas admin tercatat dengan `is_demo = true`.                                             |
| Autentikasi Admin       | [src/routes/auth.js](src/routes/auth.js), [src/middleware/auth.js](src/middleware/auth.js), [scripts/create-admin.js](scripts/create-admin.js) | Hash password bcrypt, verifikasi login, penandatanganan JWT 8 jam ke cookie `admin_token`.                                                    |
| CRUD Kamar & Fasilitas  | [src/routes/admin.js](src/routes/admin.js), [src/db.js](src/db.js)                                                                             | Operasi transaksional kamar & `room_facilities` via `UNNEST`; memetakan kode error Postgres `23505`/`23503` ke HTTP `422`.                    |
| Upload & Manajemen Foto | [src/routes/admin.js](src/routes/admin.js), [src/lib/upload.js](src/lib/upload.js)                                                             | Validasi _magic bytes_ JPEG/PNG/WEBP, simpan ke GCS atau disk, atur foto pertama sebagai cover, dan hapus file saat rollback/hapus foto.      |
| Error Handling          | [src/errors.js](src/errors.js), [src/middleware/error.js](src/middleware/error.js)                                                             | Menyeragamkan format error JSON (`{ error, details? }`).                                                                                      |

---

## 7. Application Workflow

1. **Siklus Request Standar:** Request masuk → `trust proxy` → `helmet` → `cors`
   → `express.json (100kb)` → `cookieParser` → global rate limit (`300/menit`) →
   router (`public` / `auth` / `requireAdmin + admin`) → validasi Zod →
   query/transaksi PostgreSQL → respons `{ data: ... }` atau `{ ok: true }`.
2. **Alur Autentikasi:** Admin mengirim `{ email, password }` ke
   `POST /api/auth/login` (limit 5/15m) → verifikasi `bcryptjs` → set cookie
   `httpOnly` `admin_token` (`sameSite: 'none'` jika `COOKIE_SECURE=true`,
   selain itu `'lax'`) → pengecekan sesi via `GET /api/auth/me`.
3. **Alur Upload Foto:** Multer menampung hingga 10 file di memori →
   `checkImageSignature()` memverifikasi _magic bytes_ → `storeUploadedFiles()`
   menulis ke GCS atau `UPLOAD_DIR` → transaksi `withTx()` mengunci baris kamar
   (`FOR UPDATE`), menentukan `sort_order`, dan menjadikan foto pertama sebagai
   cover bila belum ada foto → jika DB gagal, file otomatis dihapus via
   `removeStored()`.
4. **Alur Proxy Chatbot:** `POST /api/chat` (limit 20/menit) → validasi pesan
   (1–500 karakter) → muat properti & URL WhatsApp → jika `FASTAPI_URL` kosong,
   langsung kembalikan fallback → jika terisi, ambil maks 100 kamar
   terverifikasi dan `POST {FASTAPI_URL}/chat` dengan `AbortController` →
   kembalikan `{ answer, fallback: false, whatsapp_url }` atau fallback FAQ
   dengan HTTP `200` bila gagal.

---

## 8. API Documentation

Konvensi respons: sukses mengembalikan `{ "data": ... }` atau `{ "ok": true }`;
error mengembalikan `{ "error": "pesan" }` (ditambah `details` untuk error
validasi `422`).

### Sistem & Aset Statis

| Method | Path         | Auth   | Keterangan                                                                                 | Handler                  |
| ------ | ------------ | ------ | ------------------------------------------------------------------------------------------ | ------------------------ |
| `GET`  | `/health`    | Publik | Mengecek koneksi DB (`SELECT 1`); `200 { ok: true }` atau `503 { ok: false }`              | [src/app.js](src/app.js) |
| `GET`  | `/uploads/*` | Publik | Menyajikan file foto lokal (`dotfiles: 'deny'`); hanya aktif jika `GCS_BUCKET_NAME` kosong | [src/app.js](src/app.js) |

### API Publik (`/api`)

| Method | Path                 | Auth                       | Request (Query / Body)                                                 | Response                                                                                    | Handler                                      |
| ------ | -------------------- | -------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `GET`  | `/api/rooms`         | Publik                     | Query: `status?`, `ac?` (`true\|false`), `min_price?`, `max_price?`    | `200 { data: Room[] }` (hanya aktif & `verified`)                                           | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/rooms/popular` | Publik                     | —                                                                      | `200 { data: Room[], message: string \| null }` (maks 5 berdasarkan `popularity_reference`) | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/rooms/:code`   | Publik                     | Param: `code` (_case-insensitive_)                                     | `200 { data: Room & { whatsapp_url } }`; `404` jika tidak ditemukan                         | [src/routes/public.js](src/routes/public.js) |
| `GET`  | `/api/property`      | Publik                     | —                                                                      | `200 { data: PublicProperty \| null }`                                                      | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/events`        | Opsional (`optionalAdmin`) | Limit 60/m. Body: `{ room_code, event_type: 'room_view'\|'wa_click' }` | `201 { ok: true }`; `404` jika kamar tidak ada                                              | [src/routes/public.js](src/routes/public.js) |
| `POST` | `/api/chat`          | Publik                     | Limit 20/m. Body: `{ message (1..500) }`                               | `200 { data: { answer, fallback, whatsapp_url } }`                                          | [src/routes/public.js](src/routes/public.js) |

### Autentikasi Admin (`/api/auth`)

| Method | Path               | Auth   | Request Body                       | Response                                                                   | Handler                                  |
| ------ | ------------------ | ------ | ---------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `POST` | `/api/auth/login`  | Publik | Limit 5/15m. `{ email, password }` | `200 { data: { id, email } }` + set cookie `admin_token`; `401` jika salah | [src/routes/auth.js](src/routes/auth.js) |
| `POST` | `/api/auth/logout` | Publik | —                                  | `200 { ok: true }` + hapus cookie `admin_token`                            | [src/routes/auth.js](src/routes/auth.js) |
| `GET`  | `/api/auth/me`     | Admin  | —                                  | `200 { data: { id, email } }`; `401` jika belum login                      | [src/routes/auth.js](src/routes/auth.js) |

### API Admin (`/api/admin`)

_(Seluruh endpoint di bawah ini wajib autentikasi `requireAdmin`.)_

| Method   | Path                                   | Request (Params / Body)                                                                                                                          | Response                                                                                            | Handler                                    |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------ | --- |
| `GET`    | `/api/admin/summary`                   | —                                                                                                                                                | `200 { data: { total_active, available, occupied, unconfirmed, last_updated }, unconfirmed_rooms }` | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/rooms`                     | —                                                                                                                                                | `200 { data: AdminRoom[] }` (termasuk draft & `is_active`)                                          | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/rooms`                     | `{ code, room_type, house ('depan'\|'belakang'), price_monthly, has_ac?, size_m2?, description?, status?, verification_status?, facility_ids? }` | `201 { data: AdminRoom }`; `422` duplikat kode / fasilitas invalid                                  | [src/routes/admin.js](src/routes/admin.js) |
| `PUT`    | `/api/admin/rooms/:id`                 | Param `id`; body parsial field kamar (min. 1 field)                                                                                              | `200 { data: AdminRoom }`; `400`/`404`/`422`                                                        | [src/routes/admin.js](src/routes/admin.js) |
| `DELETE` | `/api/admin/rooms/:id`                 | Param `id`                                                                                                                                       | `200 { ok: true }` (menghapus kamar & file foto)                                                    | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/rooms/:id/status`          | Param `id`; `{ status: 'available'\|'occupied'\|'unconfirmed' }`                                                                                 | `200 { data: AdminRoom }`                                                                           | [src/routes/admin.js](src/routes/admin.js) |
| `POST`   | `/api/admin/rooms/:id/photos`          | Multipart `photos` (1–10 gambar, maks 5 MB, JPG/PNG/WEBP)                                                                                        | `201 { data: [{ id, url, is_cover, sort_order }] }`                                                 | [src/routes/admin.js](src/routes/admin.js) |
| `PATCH`  | `/api/admin/rooms/:id/photos/:photoId` | `{ is_cover?: true, sort_order?: int }` (min. 1 field)                                                                                           | `200 { data: AdminRoom }`                                                                           | [src/routes/admin.js](src/routes/admin.js) |
| `DELETE` | `/api/admin/rooms/:id/photos/:photoId` | Params `id`, `photoId`                                                                                                                           | `200 { data: AdminRoom }` (otomatis mempromosikan cover baru jika cover dihapus)                    | [src/routes/admin.js](src/routes/admin.js) |
| `GET`    | `/api/admin/property`                  | —                                                                                                                                                | `200 { data: FullProperty \| null }`                                                                | [src/routes/admin.js](src/routes/admin.js) |
| `PUT`    | `/api/admin/property`                  | `{ name, address, maps_url?, latitude?, longitude?, whatsapp_number? (^62\d{8,13}$), wa_message_template? }`                                     | `200 { data: FullProperty }` (upsert singleton `id = 1`)                                            | [src/routes/admin.js](src/routes/admin.js) | .   |

---

## 9. Database Structure

Didefinisikan dalam satu skema idempoten [db/schema.sql](db/schema.sql)
(termasuk seed 9 baris master `facilities`: `AC`, `Kamar mandi dalam`, `WiFi`,
`Lemari`, `Kasur`, `Meja belajar`, `Parkir motor`, `Dapur bersama`, `Listrik`).

```mermaid
erDiagram
  rooms ||--o{ room_facilities : "memiliki"
  facilities ||--o{ room_facilities : "dipakai"
  rooms ||--o{ room_photos : "memiliki"
  rooms ||--o{ room_events : "mencatat"
  rooms ||--o{ popularity_reference : "dirujuk"

  rooms {
    int id PK
    text code UK
    text room_type
    text house
    int price_monthly
    boolean has_ac
    numeric size_m2
    text status
    boolean is_active
    text verification_status
  }
  facilities {
    int id PK
    text name UK
    text icon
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
    boolean is_demo
  }
  popularity_reference {
    int id PK
    int room_id FK
    text metric
    numeric value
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
  }
```

- **Constraint & Index Penting:**
  - `one_cover_per_room`: partial unique index pada
    `room_photos (room_id) WHERE is_cover` (maksimal 1 foto sampul per kamar).
  - `room_events_room_type`: index pada `room_events (room_id, event_type)`.
  - `property_settings`: singleton dengan
    `id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1)`.

---

## 10. Configuration & Environment

Seluruh variabel yang dibaca di [src/config.js](src/config.js) dan
[Dockerfile](Dockerfile) (template di [.env.example](.env.example)):

| Variabel                            | Wajib                                                 | Default                              | Fungsi                                                                     |
| ----------------------------------- | ----------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `PORT`                              | Tidak                                                 | `3000` (`8080` di Docker)            | Port listen HTTP server                                                    |
| `NODE_ENV`                          | Tidak                                                 | `production` (di Docker)             | Mode environment Node.js                                                   |
| `DATABASE_URL`                      | Kondisional (jika `CLOUD_SQL_CONNECTION_NAME` kosong) | `""`                                 | Connection string PostgreSQL                                               |
| `PGSSL`                             | Tidak                                                 | `false`                              | Set `'true'` untuk SSL (`rejectUnauthorized: false`) pada `DATABASE_URL`   |
| `CLOUD_SQL_CONNECTION_NAME`         | Kondisional                                           | `""`                                 | Nama koneksi instance Cloud SQL (`/cloudsql/<name>`)                       |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Kondisional (wajib jika pakai Cloud SQL socket)       | `""`                                 | Kredensial & nama database Cloud SQL                                       |
| `JWT_SECRET`                        | **Ya**                                                | — _(error saat startup jika kosong)_ | Secret untuk menandatangani token JWT `admin_token`                        |
| `CORS_ORIGIN`                       | Tidak                                                 | `http://localhost:5173`              | Origin frontend yang diizinkan (bisa dipisah koma)                         |
| `COOKIE_SECURE`                     | Tidak                                                 | `false`                              | Set `'true'` di HTTPS produksi (`secure: true`, `sameSite: 'none'`)        |
| `GCS_BUCKET_NAME`                   | Tidak                                                 | `""`                                 | Nama bucket GCS untuk upload foto; jika kosong memakai disk lokal          |
| `GCS_PUBLIC_BASE_URL`               | Tidak                                                 | `""`                                 | Base URL publik/CDN opsional untuk objek GCS                               |
| `UPLOAD_DIR`                        | Tidak                                                 | `uploads`                            | Direktori lokal penyimpanan foto saat `GCS_BUCKET_NAME` kosong             |
| `PUBLIC_BASE_URL`                   | Tidak                                                 | `""`                                 | Prefix origin publik untuk membangun URL `/uploads/<file>`                 |
| `FASTAPI_URL`                       | Tidak                                                 | `""`                                 | Base URL layanan FastAPI chatbot; jika kosong, `/api/chat` selalu fallback |
| `CHAT_TIMEOUT_MS`                   | Tidak                                                 | `8000`                               | Batas waktu (ms) request ke `{FASTAPI_URL}/chat`                           |

---

## 11. Installation & Setup

```bash
# 1. Instal dependensi
npm install

# 2. Salin & isi variabel environment
cp .env.example .env

# 3. Terapkan skema database & seed fasilitas awal
npm run db:schema

# 4. Buat atau perbarui akun admin (password minimal 8 karakter)
npm run admin:create -- admin@example.com PasswordMinimal8Karakter
```

---

## 12. Running & Testing

```bash
# Mode pengembangan (auto-reload dengan node --watch)
npm run dev

# Mode produksi
npm start

# Build & jalankan container Docker
docker build -t kost-umik-api .
docker run -p 8080:8080 --env-file .env kost-umik-api
```

> [!NOTE] Saat ini belum ada skrip `test`, `build`, atau `lint` pada
> [package.json](package.json).

---

## 13. Important Files & Entry Points

- [src/server.js](src/server.js) — Entry point utama (`main` di `package.json` &
  `CMD` di `Dockerfile`).
- [src/app.js](src/app.js) — Factory aplikasi Express, middleware keamanan,
  `/health`, `/uploads`, dan mounting rute.
- [src/config.js](src/config.js) — Parsing `.env` & validasi fail-fast.
- [src/db.js](src/db.js) — Pool PostgreSQL & helper transaksi `withTx`.
- [src/routes/public.js](src/routes/public.js),
  [src/routes/auth.js](src/routes/auth.js),
  [src/routes/admin.js](src/routes/admin.js) — Seluruh handler endpoint API.
- [src/lib/upload.js](src/lib/upload.js) — Validasi _magic bytes_ & penyimpanan
  foto GCS/lokal.
- [db/schema.sql](db/schema.sql) — Skema kanonik database & seed fasilitas.
- [scripts/create-admin.js](scripts/create-admin.js) — CLI pembuatan akun admin.

---

## 14. Known Limitations & Technical Notes

1. **Ketidakcocokan Kontrak Chatbot dengan `kost-umik-susi-ai`:**
   `POST /api/chat` mengirim payload `{ message, rooms, property }` ke
   `POST {FASTAPI_URL}/chat` dan mengharapkan `{ answer: string }`, sedangkan
   `kost-umik-susi-ai` saat ini mengekspos `POST /api/v1/chat` dengan format
   envelope `{ success, data: { reply, ... } }`.
2. **Endpoint yang Belum Tersedia:**
   - Belum ada endpoint daftar fasilitas (`GET /api/facilities` atau
     `/api/admin/facilities`) meskipun `facility_ids` dipakai saat
     membuat/mengubah kamar.
   - `rooms.is_active` belum dapat diubah lewat API
     (`POST`/`PUT /api/admin/rooms` belum memasukkan `is_active` ke daftar kolom
     yang diizinkan).
   - Belum ada endpoint untuk mengisi `popularity_reference` atau membaca
     statistik `room_events`.
   - Belum ada endpoint `/api/admin/users` (yang direferensikan oleh helper di
     `kost-umik-susi-fe/src/api/auth.js`).
3. **Item yang Masih Menunggu Konfirmasi Bisnis (`KONFIRMASI` di kode):**
   - `BEST_SELLER_METRIC = 'best_seller'` pada
     [src/routes/public.js](src/routes/public.js) (definisi "kamar paling
     diminati").
   - Data awal `property_settings` (nomor WhatsApp resmi & koordinat) kosong
     hingga diisi melalui `PUT /api/admin/property`.
4. **Catatan Teknis Operasional:**
   - `package.json` mencantumkan `"node": ">=22"`, sedangkan
     [Dockerfile](Dockerfile) memakai `node:26-alpine`.
   - Belum ada _test suite_, linter, spesifikasi OpenAPI, maupun sistem migrasi
     inkremental (hanya [db/schema.sql](db/schema.sql) idempoten).
   - Pada `POST /api/admin/rooms/:id/photos`, file diunggah ke GCS/disk terlebih
     dahulu sebelum pengecekan keberadaan kamar di DB (dimitigasi dengan
     pembersihan `removeStored()` di blok `catch`).
