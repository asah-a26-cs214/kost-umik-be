import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compareMigrations,
  formatMigrationReport,
  listRepoSqlEntries,
} from './schemaMigrations.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const migrationsDir = path.join(repoRoot, 'db/migrations');
const seedsDir = path.join(repoRoot, 'db/seeds');

describe('schemaMigrations utilities', () => {
  it('detects all applied, partial pending, and DB-only entries accurately', () => {
    const repoEntries = [
      { version: 'migrations/001_a.sql', kind: 'migration', filename: '001_a.sql' },
      { version: 'migrations/002_b.sql', kind: 'migration', filename: '002_b.sql' },
      { version: 'seeds/001_s.sql', kind: 'seed', filename: '001_s.sql' },
    ];
    const appliedRows = [
      { version: 'migrations/001_a.sql', kind: 'migration', filename: '001_a.sql', applied_at: '2026-12-17T00:00:00Z' },
      { version: 'migrations/999_legacy.sql', kind: 'migration', filename: '999_legacy.sql', applied_at: '2026-12-01T00:00:00Z' },
    ];

    const diff = compareMigrations(repoEntries, appliedRows);
    assert.equal(diff.applied.length, 1);
    assert.equal(diff.applied[0].version, 'migrations/001_a.sql');
    assert.deepEqual(
      diff.pending.map((item) => item.version),
      ['migrations/002_b.sql', 'seeds/001_s.sql'],
    );
    assert.deepEqual(
      diff.unknownInDb.map((item) => item.version),
      ['migrations/999_legacy.sql'],
    );

    const report = formatMigrationReport(diff);
    assert.match(report, /Belum dijalankan : 2/);
    assert.match(report, /\[PENDING\] migrations\/002_b\.sql/);
    assert.match(report, /\[DB-ONLY\] migrations\/999_legacy\.sql/);
  });

  it('supports migrationsOnly filter cleanly', () => {
    const repoEntries = [
      { version: 'migrations/001_a.sql', kind: 'migration', filename: '001_a.sql' },
      { version: 'seeds/001_s.sql', kind: 'seed', filename: '001_s.sql' },
    ];
    const appliedRows = [
      { version: 'migrations/001_a.sql', kind: 'migration', filename: '001_a.sql', applied_at: '2026-12-17T00:00:00Z' },
    ];

    const diff = compareMigrations(repoEntries, appliedRows, { migrationsOnly: true });
    assert.equal(diff.applied.length, 1);
    assert.equal(diff.pending.length, 0);

    const report = formatMigrationReport(diff, { migrationsOnly: true });
    assert.match(report, /migrasi saja/);
    assert.match(report, /Semua berkas yang dipantau sudah tercatat dijalankan/);
  });

  it('migration 006 is transactional, idempotent, and records every current migration and seed in repo', () => {
    const sqlPath = path.join(migrationsDir, '006_schema_migrations.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    assert.match(sql, /^\s*BEGIN;/m);
    assert.match(sql, /^\s*COMMIT;/m);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS schema_migrations/i);
    assert.match(sql, /ON CONFLICT \(version\) DO NOTHING/i);
    assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE)\b/i);

    const repoEntries = listRepoSqlEntries({ migrationsDir, seedsDir });
    assert.ok(repoEntries.length >= 9, 'Expected at least 6 migrations + 3 seeds');
    for (const entry of repoEntries) {
      assert.ok(
        sql.includes(`'${entry.version}'`),
        `006_schema_migrations.sql must record '${entry.version}'`,
      );
    }
  });
});
