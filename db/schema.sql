-- Skema database Katalog Kamar Kost Umik Susi (sesuai PRD v1.2, bagian 8)
-- Jalankan sekali di Supabase SQL Editor atau: npm run db:schema

CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rooms (
  id                  SERIAL PRIMARY KEY,
  code                TEXT NOT NULL UNIQUE,
  room_type           TEXT NOT NULL,
  house               TEXT NOT NULL CHECK (house IN ('depan', 'belakang')),
  price_monthly       INTEGER NOT NULL CHECK (price_monthly >= 0),
  has_ac              BOOLEAN NOT NULL DEFAULT false,
  size_m2             NUMERIC(6, 2),
  description         TEXT,
  status              TEXT NOT NULL DEFAULT 'unconfirmed'
                        CHECK (status IN ('available', 'occupied', 'unconfirmed')),
  is_active           BOOLEAN NOT NULL DEFAULT true,
  verification_status TEXT NOT NULL DEFAULT 'draft'
                        CHECK (verification_status IN ('draft', 'verified')),
  data_source         TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facilities (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  icon TEXT
);

CREATE TABLE IF NOT EXISTS room_facilities (
  room_id     INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  PRIMARY KEY (room_id, facility_id)
);

CREATE TABLE IF NOT EXISTS room_photos (
  id           SERIAL PRIMARY KEY,
  room_id      INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_cover     BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Satu sampul per kamar
CREATE UNIQUE INDEX IF NOT EXISTS one_cover_per_room ON room_photos (room_id) WHERE is_cover;
CREATE INDEX IF NOT EXISTS rooms_public_listing_idx ON rooms (is_active, verification_status, code);
CREATE INDEX IF NOT EXISTS room_photos_order_idx ON room_photos (room_id, sort_order, id);

CREATE TABLE IF NOT EXISTS property_settings (
  id                  INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name                TEXT NOT NULL,
  address             TEXT NOT NULL,
  maps_url            TEXT,
  latitude            DOUBLE PRECISION,
  longitude           DOUBLE PRECISION,
  whatsapp_number     TEXT,
  wa_message_template TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fitur tambahan (FR-10)
CREATE TABLE IF NOT EXISTS room_events (
  id         BIGSERIAL PRIMARY KEY,
  room_id    INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('room_view', 'wa_click')),
  is_demo    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_events_room_type ON room_events (room_id, event_type);

-- Diisi hanya dari data acuan yang sudah disetujui pengelola (FR-07)
CREATE TABLE IF NOT EXISTS popularity_reference (
  id      SERIAL PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  metric  TEXT NOT NULL,
  period  TEXT,
  value   NUMERIC NOT NULL,
  source  TEXT NOT NULL
);

-- Master fasilitas awal (bisa ditambah/diubah langsung di database)
INSERT INTO facilities (name, icon) VALUES
  ('AC', 'snowflake'),
  ('Kamar mandi dalam', 'bath'),
  ('WiFi', 'wifi'),
  ('Lemari', 'wardrobe'),
  ('Kasur', 'bed'),
  ('Meja belajar', 'desk'),
  ('Parkir motor', 'motorcycle'),
  ('Dapur bersama', 'kitchen'),
  ('Listrik', 'bolt')
ON CONFLICT (name) DO NOTHING;



