import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, runMigrations } from '@main/db/migrations';

describe('runMigrations', () => {
  it('menjalankan semua migrasi dari database kosong', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    const version = runMigrations(db);

    expect(version).toBe(MIGRATIONS[MIGRATIONS.length - 1]?.version);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as { name: string }[];
    expect(tables.map((table) => table.name)).toEqual(
      expect.arrayContaining(['accounts', 'settings', 'usage_samples', 'events', 'schema_version']),
    );

    const applied = db.prepare('SELECT version FROM schema_version ORDER BY version').all() as {
      version: number;
    }[];
    expect(applied.map((row) => row.version)).toEqual(
      MIGRATIONS.map((migration) => migration.version),
    );
    db.close();
  });

  it('idempoten saat dijalankan dua kali', () => {
    const db = new Database(':memory:');
    runMigrations(db);
    expect(runMigrations(db)).toBe(MIGRATIONS[MIGRATIONS.length - 1]?.version);
    const count = db.prepare('SELECT COUNT(*) AS total FROM schema_version').get() as {
      total: number;
    };
    expect(count.total).toBe(MIGRATIONS.length);
    db.close();
  });

  it('mengaktifkan foreign key usage_samples ke accounts', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db);
    expect(() =>
      db
        .prepare(
          `INSERT INTO usage_samples
             (account_id, sampled_at, status, usage_percent, source)
           VALUES (?, ?, 'idle', NULL, 'estimate')`,
        )
        .run('00000000-0000-4000-8000-000000000000', new Date().toISOString()),
    ).toThrow();
    db.close();
  });
});
