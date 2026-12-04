import 'dotenv/config';

for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[key]) {
    throw new Error(`Environment variable ${key} belum diisi (lihat .env.example)`);
  }
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL,
  pgSsl: process.env.PGSSL === 'true',
  jwtSecret: process.env.JWT_SECRET,
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? '').replace(/\/$/, ''),
  fastapiUrl: (process.env.FASTAPI_URL ?? '').replace(/\/$/, ''),
  chatTimeoutMs: Number(process.env.CHAT_TIMEOUT_MS ?? 8000),
};
