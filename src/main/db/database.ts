import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { Logger } from '@main/logging/logger';
import { runMigrations } from './migrations';

export const DATABASE_FILENAME = 'muse-deck-pro.sqlite3';
const BACKUP_DIRNAME = 'backups';
const MAX_BACKUPS = 7;

export interface OpenDatabaseResult {
  db: Database.Database;
  databasePath: string;
  /** Path file korup yang dipindahkan, bila pemulihan terjadi. */
  recoveredCorruptPath: string | null;
}

/** integrity_check mengembalikan hasil selain 'ok'. */
export class IntegrityCheckError extends Error {
  constructor(readonly detail: string) {
    super(`integrity_check gagal: ${detail}`);
    this.name = 'IntegrityCheckError';
  }
}

const CORRUPT_ERROR_CODES: ReadonlySet<string> = new Set(['SQLITE_CORRUPT', 'SQLITE_NOTADB']);

/**
 * Hanya kerusakan database yang terbukti yang boleh memicu pemindahan file
 * ke .corrupt: integrity_check gagal, SQLITE_CORRUPT, atau SQLITE_NOTADB.
 * Error lain (migrasi gagal, izin, disk penuh, versi terlalu baru) tidak
 * boleh menyentuh file database.
 */
export function isCorruptDatabaseError(error: unknown): boolean {
  if (error instanceof IntegrityCheckError) {
    return true;
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' && CORRUPT_ERROR_CODES.has(code);
  }
  return false;
}

function timestampForFilename(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

function uniquePath(basePath: string): string {
  if (!existsSync(basePath)) {
    return basePath;
  }
  let counter = 1;
  let candidate = `${basePath}-${counter}`;
  while (existsSync(candidate)) {
    counter += 1;
    candidate = `${basePath}-${counter}`;
  }
  return candidate;
}

/**
 * Memindahkan database yang terbukti korup beserta file WAL/SHM-nya ke nama
 * .corrupt-<timestamp>. Data lama tidak pernah ditimpa atau dihapus di sini.
 */
function moveCorruptDatabase(databasePath: string, now: Date): string {
  const corruptPath = uniquePath(`${databasePath}.corrupt-${timestampForFilename(now)}`);
  renameSync(databasePath, corruptPath);
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${databasePath}${suffix}`;
    if (existsSync(sidecar)) {
      renameSync(sidecar, `${corruptPath}${suffix}`);
    }
  }
  return corruptPath;
}

/**
 * Menyalin database ke backups/pre-migrate-<versi>.sqlite3 sebelum migrasi
 * pending dijalankan. WAL di-checkpoint dulu agar salinan lengkap.
 * Salinan yang sudah ada tidak ditimpa.
 */
function backupBeforeMigration(
  db: Database.Database,
  userDataDir: string,
  databasePath: string,
  currentVersion: number,
  logger: Logger,
): void {
  const backupDir = join(userDataDir, BACKUP_DIRNAME);
  mkdirSync(backupDir, { recursive: true });
  const backupPath = uniquePath(join(backupDir, `pre-migrate-${currentVersion}.sqlite3`));
  db.pragma('wal_checkpoint(TRUNCATE)');
  copyFileSync(databasePath, backupPath);
  logger.info('Cadangan pre-migrate dibuat', {
    fromVersion: currentVersion,
    backupPath,
  });
}

function openAndMigrate(
  userDataDir: string,
  databasePath: string,
  logger: Logger,
): Database.Database {
  const db = new Database(databasePath);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    db.pragma('busy_timeout = 5000');

    const integrity = db.pragma('integrity_check', { simple: true }) as string;
    if (integrity !== 'ok') {
      throw new IntegrityCheckError(integrity);
    }

    runMigrations(db, undefined, {
      beforeMigrate: (currentVersion) =>
        backupBeforeMigration(db, userDataDir, databasePath, currentVersion, logger),
    });
    return db;
  } catch (error) {
    try {
      db.close();
    } catch {
      // Database yang korup mungkin tidak bisa ditutup bersih; abaikan.
    }
    throw error;
  }
}

/**
 * Membuka database di userData.
 *
 * - Bila database terbukti korup (integrity_check gagal, SQLITE_CORRUPT,
 *   atau SQLITE_NOTADB), file dipindahkan ke .corrupt-<timestamp> lalu
 *   database baru dibuat dan pemanggil menampilkan banner pemulihan.
 * - Error lain dilempar apa adanya tanpa menyentuh file; pemanggil
 *   menampilkan dialog error dan keluar.
 */
export function openDatabase(
  userDataDir: string,
  logger: Logger,
  now: Date = new Date(),
): OpenDatabaseResult {
  mkdirSync(userDataDir, { recursive: true });
  const databasePath = join(userDataDir, DATABASE_FILENAME);

  try {
    const db = openAndMigrate(userDataDir, databasePath, logger);
    return { db, databasePath, recoveredCorruptPath: null };
  } catch (error) {
    if (!isCorruptDatabaseError(error) || !existsSync(databasePath)) {
      throw error;
    }
    logger.error('Database korup; memindahkan file dan membuat baru', {
      error: error instanceof Error ? error.message : String(error),
    });
    const recoveredCorruptPath = moveCorruptDatabase(databasePath, now);
    const db = openAndMigrate(userDataDir, databasePath, logger);
    return { db, databasePath, recoveredCorruptPath };
  }
}

/** Tanggal lokal YYYY-MM-DD untuk penamaan cadangan harian. */
export function localDayString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Cadangan harian memakai API backup SQLite (aman saat WAL aktif).
 * Hari dihitung dengan waktu lokal pengguna. Menyimpan 7 cadangan terakhir;
 * cadangan hari yang sama tidak dibuat ulang.
 */
export async function backupDatabaseIfDue(
  db: Database.Database,
  userDataDir: string,
  logger: Logger,
  now: Date = new Date(),
): Promise<string | null> {
  const backupDir = join(userDataDir, BACKUP_DIRNAME);
  mkdirSync(backupDir, { recursive: true });

  const day = localDayString(now);
  const backupPath = join(backupDir, `backup-${day}.sqlite3`);
  if (existsSync(backupPath)) {
    return null;
  }

  await db.backup(backupPath);
  logger.info('Cadangan database harian dibuat', { day });

  const backups = readdirSync(backupDir)
    .filter((name) => /^backup-\d{4}-\d{2}-\d{2}\.sqlite3$/.test(name))
    .sort();
  const excess = backups.slice(0, Math.max(0, backups.length - MAX_BACKUPS));
  for (const name of excess) {
    rmSync(join(backupDir, name), { force: true });
  }

  return backupPath;
}
