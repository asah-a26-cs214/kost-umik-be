import fs from 'node:fs';
import path from 'node:path';

/**
 * Memindai berkas .sql di db/migrations dan (opsional) db/seeds secara terurut leksikografis.
 */
export function listRepoSqlEntries({ migrationsDir, seedsDir = null, migrationsOnly = false }) {
  const entries = [];

  if (migrationsDir && fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.toLowerCase().endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));
    for (const filename of files) {
      entries.push({
        version: `migrations/${filename}`,
        kind: 'migration',
        filename,
      });
    }
  }

  if (!migrationsOnly && seedsDir && fs.existsSync(seedsDir)) {
    const files = fs
      .readdirSync(seedsDir)
      .filter((name) => name.toLowerCase().endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));
    for (const filename of files) {
      entries.push({
        version: `seeds/${filename}`,
        kind: 'seed',
        filename,
      });
    }
  }

  return entries;
}

/**
 * Membandingkan berkas SQL di repo dengan baris yang tercatat pada tabel schema_migrations.
 */
export function compareMigrations(repoEntries, appliedRows = [], { migrationsOnly = false } = {}) {
  const filteredRepo = migrationsOnly
    ? repoEntries.filter((entry) => entry.kind === 'migration')
    : [...repoEntries];

  const appliedMap = new Map();
  for (const row of appliedRows ?? []) {
    if (!row?.version) continue;
    if (migrationsOnly && row.kind && row.kind !== 'migration') continue;
    appliedMap.set(row.version, row);
  }

  const applied = [];
  const pending = [];
  const seenVersions = new Set();

  for (const entry of filteredRepo) {
    seenVersions.add(entry.version);
    const dbRow = appliedMap.get(entry.version);
    if (dbRow) {
      applied.push({
        ...entry,
        applied_at: dbRow.applied_at ?? null,
        notes: dbRow.notes ?? '',
      });
    } else {
      pending.push({ ...entry });
    }
  }

  const unknownInDb = [];
  for (const [version, row] of appliedMap.entries()) {
    if (!seenVersions.has(version)) {
      unknownInDb.push({
        version,
        kind: row.kind ?? 'unknown',
        filename: row.filename ?? path.basename(version),
        applied_at: row.applied_at ?? null,
      });
    }
  }

  return { applied, pending, unknownInDb };
}

function formatIsoShort(value) {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString();
}

/**
 * Memformat laporan status migrasi untuk keluaran CLI.
 */
export function formatMigrationReport(diff, { migrationsOnly = false } = {}) {
  const scopeLabel = migrationsOnly ? 'migrasi saja' : 'migrasi + seed';
  const lines = [
    `Status schema_migrations (${scopeLabel}):`,
    `  Sudah dijalankan : ${diff.applied.length}`,
    `  Belum dijalankan : ${diff.pending.length}`,
  ];

  if (diff.unknownInDb.length > 0) {
    lines.push(`  Hanya ada di DB  : ${diff.unknownInDb.length}`);
  }

  if (diff.pending.length > 0) {
    lines.push('');
    lines.push('Belum dijalankan:');
    for (const item of diff.pending) {
      lines.push(`  [PENDING] ${item.version}`);
    }
  } else {
    lines.push('');
    lines.push('Semua berkas yang dipantau sudah tercatat dijalankan.');
  }

  if (diff.applied.length > 0) {
    lines.push('');
    lines.push('Sudah tercatat di schema_migrations:');
    for (const item of diff.applied) {
      lines.push(`  [OK] ${item.version} (${formatIsoShort(item.applied_at)})`);
    }
  }

  if (diff.unknownInDb.length > 0) {
    lines.push('');
    lines.push('Tercatat di DB tetapi berkasnya tidak ada di repo:');
    for (const item of diff.unknownInDb) {
      lines.push(`  [DB-ONLY] ${item.version}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
