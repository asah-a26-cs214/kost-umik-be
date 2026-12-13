import 'dotenv/config';

if (!process.env.JWT_SECRET) {
  throw new Error('Environment variable JWT_SECRET belum diisi (lihat .env.example)');
}

const hasCloudSql = Boolean(process.env.CLOUD_SQL_CONNECTION_NAME);
if (!process.env.DATABASE_URL && !hasCloudSql) {
  throw new Error(
    'Environment variable DATABASE_URL atau CLOUD_SQL_CONNECTION_NAME belum diisi (lihat .env.example)',
  );
}
if (hasCloudSql) {
  for (const key of ['DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!process.env[key]) {
      throw new Error(`Environment variable ${key} wajib diisi saat memakai CLOUD_SQL_CONNECTION_NAME`);
    }
  }
}

const rawOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const defaultPublicWebUrl =
  rawOrigins.find((o) => /^https?:\/\//i.test(o) && !/localhost|127\.0\.0\.1/i.test(o)) ||
  rawOrigins[0] ||
  'https://kost-umik-web-occyelso6q-et.a.run.app';

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? '',
  cloudSqlConnectionName: (process.env.CLOUD_SQL_CONNECTION_NAME ?? '').trim(),
  dbUser: process.env.DB_USER ?? '',
  dbPassword: process.env.DB_PASSWORD ?? '',
  dbName: process.env.DB_NAME ?? '',
  pgSsl: process.env.PGSSL === 'true',
  jwtSecret: process.env.JWT_SECRET,
  corsOrigin: rawOrigins.length === 1 ? rawOrigins[0] : rawOrigins,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? '').replace(/\/$/, ''),
  publicWebUrl: (process.env.PUBLIC_WEB_URL ?? defaultPublicWebUrl).replace(/\/$/, ''),
  gcsBucketName: (process.env.GCS_BUCKET_NAME ?? '').trim(),
  gcsPublicBaseUrl: (process.env.GCS_PUBLIC_BASE_URL ?? '').replace(/\/$/, ''),
  fastapiUrl: (process.env.FASTAPI_URL ?? process.env.AI_API_URL ?? '').replace(/\/$/, ''),
  aiInternalKey: (process.env.AI_INTERNAL_KEY ?? '').trim(),
  chatTimeoutMs: Number(process.env.CHAT_TIMEOUT_MS ?? 8000),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? process.env.CHAT_TIMEOUT_MS ?? 12000),
};
