// Skrip baca-saja untuk melihat berkas migrasi/seed di repo yang belum tercatat di schema_migrations.
// Pemakaian:
//   npm run db:status
//   npm run db:status -- --migrations-only
//   npm run db:status -- --json
//   npm run db:status -- --fail-on-pending
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, pool } from '../src/db.js';
import {
  compareMigrations,
  formatMigrationReport,
  listRepoSqlEntries,
} from '../src/lib/schemaMigrations.js';

const args = new Set(process.argv.slice(2));
const migrationsOnly = args.has('--migrations-only');
const outputJson = args.has('--json');
const failOnPending = args.has('--fail-on-pending');

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const migrationsDir = path.join(repoRoot, 'db/migrations');
const seedsDir = path.join(repoRoot, 'db/seeds');

try {
  const repoEntries = listRepoSqlEntries({ migrationsDir, seedsDir, migrationsOnly });
  let appliedRows = [];

  try {
    const result = await query(
      `SELECT version, kind, filename, notes, applied_at
       FROM schema_migrations
       ORDER BY kind ASC, version ASC`,
    );
    appliedRows = result.rows;
  } catch (err) {
    if (err?.code === '42P01') {
      console.error(
        'Tabel schema_migrations belum ada di database ini. Jalankan db/migrations/006_schema_migrations.sql terlebih dahulu.',
      );
      process.exitCode = 1;
    } else {
      throw err;
    }
  }

  if (!process.exitCode) {
    const diff = compareMigrations(repoEntries, appliedRows, { migrationsOnly });
    if (outputJson) {
      console.log(JSON.stringify(diff, null, 2));
    } else {
      process.stdout.write(formatMigrationReport(diff, { migrationsOnly }));
    }

    if (failOnPending && diff.pending.length > 0) {
      process.exitCode = 2;
    }
  }
} finally {
  await pool.end();
}
