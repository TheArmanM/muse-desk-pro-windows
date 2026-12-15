import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import {
  backupDatabaseIfDue,
  DATABASE_FILENAME,
  isCorruptDatabaseError,
  localDayString,
  openDatabase,
} from '@main/db/database';
import { DatabaseTooNewError, MIGRATIONS, runMigrations } from '@main/db/migrations';
import { noopLogger } from '@main/logging/logger';
import { AccountsService } from '@main/services/accounts-service';

describe('openDatabase', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'muse-deck-pro-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('membuat database baru dengan WAL dan foreign_keys aktif', () => {
    const { db, recoveredCorruptPath } = openDatabase(dir, noopLogger);
    expect(recoveredCorruptPath).toBeNull();
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    db.close();
  });

  it('database rusak dipindahkan, tidak ditimpa, dan data lama utuh di file korup', () => {
    const garbage = Buffer.from('ini bukan database sqlite sama sekali');
    writeFileSync(join(dir, DATABASE_FILENAME), garbage);

    const { db, recoveredCorruptPath } = openDatabase(
      dir,
      noopLogger,
      new Date('2026-12-15T01:02:03.000Z'),
    );

    expect(recoveredCorruptPath).not.toBeNull();
    expect(existsSync(recoveredCorruptPath!)).toBe(true);
    expect(readFileSync(recoveredCorruptPath!)).toEqual(garbage);

    // Database baru berfungsi penuh.
    const accounts = new AccountsService(db);
    expect(accounts.list()).toEqual([]);
    db.close();
  });

  it('cadangan harian dibuat sekali dan hanya 7 terakhir disimpan', async () => {
    const { db } = openDatabase(dir, noopLogger);
    for (let day = 1; day <= 9; day += 1) {
      const date = new Date(2026, 11, day, 12);
      await backupDatabaseIfDue(db, dir, noopLogger, date);
    }
    const again = await backupDatabaseIfDue(db, dir, noopLogger, new Date(2026, 11, 9, 12));
    expect(again).toBeNull();

    const backups = readdirSync(join(dir, 'backups')).filter((name) => name.endsWith('.sqlite3'));
    expect(backups).toHaveLength(7);
    expect(backups).not.toContain('backup-2026-12-01.sqlite3');
    db.close();
  });

  it('skema lebih baru ditolak tanpa menyentuh file database', () => {
    const { db } = openDatabase(dir, noopLogger);
    db.prepare(
      "INSERT INTO schema_version (version, name, applied_at) VALUES (99, 'masa-depan', ?)",
    ).run(new Date().toISOString());
    db.close();
    const before = readFileSync(join(dir, DATABASE_FILENAME));

    expect(() => openDatabase(dir, noopLogger)).toThrow(DatabaseTooNewError);
    expect(() => openDatabase(dir, noopLogger)).toThrow(/perbarui aplikasi/i);
    expect(readFileSync(join(dir, DATABASE_FILENAME))).toEqual(before);
    expect(readdirSync(dir).some((name) => name.includes('.corrupt-'))).toBe(false);
  });

  it('error non-korup tidak memindahkan file database', () => {
    // Path database berupa direktori memicu error buka non-korup.
    mkdirSync(join(dir, DATABASE_FILENAME));
    expect(() => openDatabase(dir, noopLogger)).toThrow();
    expect(existsSync(join(dir, DATABASE_FILENAME))).toBe(true);
    expect(readdirSync(dir).some((name) => name.includes('.corrupt-'))).toBe(false);
  });

  it('klasifikasi error korup hanya untuk integrity dan kode korup SQLite', () => {
    expect(isCorruptDatabaseError({ code: 'SQLITE_CORRUPT' })).toBe(true);
    expect(isCorruptDatabaseError({ code: 'SQLITE_NOTADB' })).toBe(true);
    expect(isCorruptDatabaseError({ code: 'SQLITE_FULL' })).toBe(false);
    expect(isCorruptDatabaseError({ code: 'SQLITE_CANTOPEN' })).toBe(false);
    expect(isCorruptDatabaseError(new Error('migrasi gagal'))).toBe(false);
  });

  it('cadangan pre-migrate dibuat sebelum migrasi pending dijalankan', () => {
    const databasePath = join(dir, DATABASE_FILENAME);
    const oldDb = new Database(databasePath);
    runMigrations(oldDb, [MIGRATIONS[0]!]);
    oldDb
      .prepare(
        `INSERT INTO accounts
           (id, name, role, icon, color, group_name, sort_order, created_at, updated_at)
         VALUES (?, 'Lama', '', 'bot', '#7c5cff', NULL, 0, ?, ?)`,
      )
      .run(
        '00000000-0000-4000-8000-000000000001',
        new Date().toISOString(),
        new Date().toISOString(),
      );
    oldDb.close();

    const { db } = openDatabase(dir, noopLogger);
    const version = db.prepare('SELECT MAX(version) AS version FROM schema_version').get() as {
      version: number;
    };
    expect(version.version).toBe(MIGRATIONS[MIGRATIONS.length - 1]?.version);
    expect(new AccountsService(db).list().map((account) => account.name)).toEqual(['Lama']);
    db.close();

    const preMigratePath = join(dir, 'backups', 'pre-migrate-1.sqlite3');
    expect(existsSync(preMigratePath)).toBe(true);
    const backupDb = new Database(preMigratePath, { readonly: true });
    const backupVersion = backupDb
      .prepare('SELECT MAX(version) AS version FROM schema_version')
      .get() as { version: number };
    expect(backupVersion.version).toBe(1);
    backupDb.close();
  });

  it('hari cadangan dihitung dengan waktu lokal', () => {
    expect(localDayString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDayString(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });
});
