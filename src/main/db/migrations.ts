import type Database from 'better-sqlite3';

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

/**
 * Migrasi SQL berurutan. Setiap migrasi dijalankan dalam satu transaksi
 * bersama pencatatan versinya di tabel schema_version.
 * Migrasi yang sudah dirilis tidak boleh diubah; tambahkan versi baru.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'accounts-and-settings',
    sql: `
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'bot',
        color TEXT NOT NULL DEFAULT '#7c5cff',
        group_name TEXT,
        sort_order INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_accounts_sort_order ON accounts(sort_order);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'usage-samples-and-events',
    sql: `
      CREATE TABLE usage_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        sampled_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (
          status IN ('not-logged-in', 'idle', 'working', 'error', 'unknown')
        ),
        usage_percent REAL CHECK (
          usage_percent IS NULL OR (usage_percent >= 0 AND usage_percent <= 100)
        ),
        source TEXT NOT NULL CHECK (source IN ('read', 'estimate'))
      );
      CREATE INDEX idx_usage_samples_account_time
        ON usage_samples(account_id, sampled_at);

      CREATE TABLE events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        type TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_events_created_at ON events(created_at);
    `,
  },
  {
    version: 3,
    name: 'account-view-state',
    sql: `
      ALTER TABLE accounts ADD COLUMN zoom_factor REAL NOT NULL DEFAULT 1;
      ALTER TABLE accounts ADD COLUMN last_selected_at TEXT;
    `,
  },
];

export class DatabaseTooNewError extends Error {
  constructor(
    readonly databaseVersion: number,
    readonly supportedVersion: number,
  ) {
    super(
      `Database memakai skema versi ${databaseVersion}, sedangkan aplikasi ini ` +
        `hanya mendukung sampai versi ${supportedVersion}. ` +
        'Perbarui aplikasi untuk membuka database ini.',
    );
    this.name = 'DatabaseTooNewError';
  }
}

export interface MigrationHooks {
  /**
   * Dipanggil sekali sebelum migrasi pending pertama dijalankan pada
   * database yang sudah ada (versi > 0), agar pemanggil dapat menyalin
   * database ke cadangan pre-migrate. Bila hook melempar error, migrasi
   * tidak dijalankan sama sekali.
   */
  beforeMigrate?: (currentVersion: number, pending: readonly Migration[]) => void;
}

export function runMigrations(
  db: Database.Database,
  migrations: readonly Migration[] = MIGRATIONS,
  hooks: MigrationHooks = {},
): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const row = db
    .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_version')
    .get() as { version: number };
  let currentVersion = row.version;

  const supportedVersion = migrations.reduce(
    (max, migration) => Math.max(max, migration.version),
    0,
  );
  if (currentVersion > supportedVersion) {
    throw new DatabaseTooNewError(currentVersion, supportedVersion);
  }

  const pending = [...migrations]
    .filter((migration) => migration.version > currentVersion)
    .sort((a, b) => a.version - b.version);

  if (pending.length > 0 && currentVersion > 0) {
    hooks.beforeMigrate?.(currentVersion, pending);
  }

  for (const migration of pending) {
    const apply = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_version (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
    });
    apply();
    currentVersion = migration.version;
  }

  return currentVersion;
}
