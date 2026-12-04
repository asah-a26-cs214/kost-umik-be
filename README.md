# Kost Umik Susi – Backend API

Backend REST API untuk katalog kamar kost (Tim A26-CS214, Dicoding Asah). Dibangun dengan Express 5, PostgreSQL (Supabase), dan proxy ke layanan FastAPI untuk chatbot.

## Menjalankan lokal

```bash
npm install
cp .env.example .env        # lalu isi DATABASE_URL, JWT_SECRET, dll.
npm run db:schema           # atau jalankan db/schema.sql di SQL Editor Supabase
npm run admin:create -- admin@contoh.com passwordKuat123
npm run dev
```

Cek server: `GET http://localhost:3000/health`

## Endpoint

### Publik

| Metode | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/rooms` | Daftar kamar terverifikasi. Filter: `status`, `ac=true/false`, `min_price`, `max_price` |
| GET | `/api/rooms/popular` | Kamar paling diminati, hanya dari data acuan yang disetujui |
| GET | `/api/rooms/:code` | Detail kamar + `whatsapp_url` berisi pesan template |
| GET | `/api/property` | Alamat, koordinat, tautan peta, nomor WhatsApp kost |
| POST | `/api/events` | Catat `room_view` atau `wa_click` |
| POST | `/api/chat` | Tanya chatbot. Jika FastAPI gagal, balas FAQ statis + tautan WhatsApp |

### Auth

| Metode | Endpoint | Keterangan |
|---|---|---|
| POST | `/api/auth/login` | Set cookie `admin_token` (httpOnly, 8 jam). Dibatasi 5 percobaan per 15 menit |
| POST | `/api/auth/logout` | Hapus cookie |
| GET | `/api/auth/me` | Cek sesi aktif |

### Admin (perlu cookie sesi)

| Metode | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/admin/summary` | Total aktif, tersedia, terisi, belum terkonfirmasi, waktu update terakhir |
| GET | `/api/admin/rooms` | Semua kamar termasuk draft |
| POST | `/api/admin/rooms` | Tambah kamar |
| PUT | `/api/admin/rooms/:id` | Ubah data kamar (partial) |
| DELETE | `/api/admin/rooms/:id` | Hapus kamar beserta fotonya |
| PATCH | `/api/admin/rooms/:id/status` | Ubah status cepat: `available`, `occupied`, `unconfirmed` |
| POST | `/api/admin/rooms/:id/photos` | Unggah foto (multipart, field `photos`, maks 10 file, 5 MB per file, JPG/PNG/WEBP) |
| PATCH | `/api/admin/rooms/:id/photos/:photoId` | Atur sampul (`is_cover: true`) dan urutan (`sort_order`) |
| DELETE | `/api/admin/rooms/:id/photos/:photoId` | Hapus satu foto |
| GET | `/api/admin/property` | Data properti lengkap |
| PUT | `/api/admin/property` | Ubah data properti dan template WhatsApp |

Format respons sukses: `{ "data": ... }`. Format error: `{ "error": "pesan" }`.

Kode HTTP: 400 input tidak valid, 401 belum login, 404 data tidak ditemukan, 422 validasi gagal, 500 kesalahan server.

## Kontrak chatbot ke FastAPI

Backend mengirim `POST {FASTAPI_URL}/chat` dengan body:

```json
{ "message": "berapa harga kamar AC?", "rooms": [ ... ], "property": { ... } }
```

FastAPI harus membalas `{ "answer": "teks jawaban" }`. Jika tidak ada respons, timeout, atau format salah, backend membalas `fallback: true` dengan FAQ statis.

## Catatan implementasi

- **Penyimpanan foto**: saat ini memakai folder lokal `UPLOAD_DIR`, dan database hanya menyimpan `storage_path`. Untuk production, ganti `lib/upload.js` ke Supabase Storage dan simpan path-nya.
- **Keamanan**: password di-hash dengan bcrypt, JWT disimpan di cookie httpOnly, input divalidasi dengan zod, ukuran body dibatasi, rate limit diterapkan, dan magic bytes foto dicek di server.
- **Perubahan dari PRD**: hapus foto memakai `/photos/:photoId` (bukan body), dan sampul serta urutan foto diatur lewat `PATCH /photos/:photoId`.
- **Respons chatbot**: fallback dikembalikan dengan HTTP 200 plus flag `fallback: true`, agar frontend tetap bisa menampilkan FAQ tanpa menangani error.

## Yang masih perlu diputuskan (KONFIRMASI)

- Metrik "kamar paling diminati" (saat ini `best_seller` di `src/routes/public.js`).
- Nomor WhatsApp dan koordinat resmi kost.
- Pemilik akun Supabase dan hosting setelah capstone.
