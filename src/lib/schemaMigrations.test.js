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

  it('migration 006 is transactional, idempotent, and records the 9 baseline migrations and seeds', () => {
    const sqlPath = path.join(migrationsDir, '006_schema_migrations.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    assert.match(sql, /^\s*BEGIN;/m);
    assert.match(sql, /^\s*COMMIT;/m);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS schema_migrations/i);
    assert.match(sql, /ON CONFLICT \(version\) DO NOTHING/i);
    assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE)\b/i);

    const baselineVersions = [
      'migrations/001_group2_available_from_faq_profile.sql',
      'migrations/002_group3_summary_and_tracking.sql',
      'migrations/003_maintenance_logs.sql',
      'migrations/004_chat_answers.sql',
      'migrations/005_shared_facilities_scope.sql',
      'migrations/006_schema_migrations.sql',
      'seeds/001_faq_from_ai_kb_draft.sql',
      'seeds/002_faq_sync_verified_reference.sql',
      'seeds/003_room_photos_from_reference.sql',
    ];
    for (const version of baselineVersions) {
      assert.ok(
        sql.includes(`'${version}'`),
        `006_schema_migrations.sql must record baseline '${version}'`,
      );
    }

    const repoEntries = listRepoSqlEntries({ migrationsDir, seedsDir });
    assert.ok(repoEntries.length >= baselineVersions.length);
  });

  it('seed 004_facility_kursi_for_ab_rooms.sql is transactional, additive, idempotent, covers 20 A/B rooms, and records itself', () => {
    const sqlPath = path.join(seedsDir, '004_facility_kursi_for_ab_rooms.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    assert.match(sql, /^\s*BEGIN;/m);
    assert.match(sql, /^\s*COMMIT;/m);
    assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE)\b/i);
    assert.match(sql, /INSERT INTO facilities\s*\(name,\s*icon,\s*scope\)/i);
    assert.match(sql, /'Kursi',\s*'chair',\s*'room'/);
    assert.match(sql, /INSERT INTO room_facilities/i);
    assert.match(sql, /ON CONFLICT \(room_id, facility_id\) DO NOTHING/i);
    assert.match(sql, /'seeds\/004_facility_kursi_for_ab_rooms\.sql'/);

    const expectedCodes = [
      'A-1', 'A-2', 'A-3', 'A-4',
      ...Array.from({ length: 16 }, (_, i) => `B-${i + 1}`),
    ];
    for (const code of expectedCodes) {
      assert.ok(sql.includes(`'${code}'`), `Seed 004 must include room code '${code}'`);
    }
  });
});
