import type Database from 'better-sqlite3';
import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type Settings,
  type UpdateSettingsInput,
} from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

const SETTINGS_KEY = 'app-settings';

/**
 * Setting disimpan sebagai satu baris JSON berversi skema zod.
 * Bila baris yang tersimpan tidak valid, nilai bawaan dikembalikan dan
 * baris lama TIDAK ditimpa sampai pengguna mengubah setting secara eksplisit.
 */
export class SettingsService {
  constructor(
    private readonly db: Database.Database,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get(): Settings {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get(SETTINGS_KEY) as { value_json: string } | undefined;
    if (!row) {
      return { ...DEFAULT_SETTINGS };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(row.value_json) as unknown;
    } catch {
      this.logger.warn('Setting tersimpan bukan JSON valid; memakai nilai bawaan');
      return { ...DEFAULT_SETTINGS };
    }

    // Gabungkan dengan bawaan agar kunci baru dari versi aplikasi berikutnya
    // tetap punya nilai, lalu validasi keseluruhan.
    const merged =
      typeof parsedJson === 'object' && parsedJson !== null
        ? { ...DEFAULT_SETTINGS, ...(parsedJson as Record<string, unknown>) }
        : parsedJson;
    const result = settingsSchema.safeParse(merged);
    if (!result.success) {
      this.logger.warn('Setting tersimpan tidak lolos skema; memakai nilai bawaan');
      return { ...DEFAULT_SETTINGS };
    }
    return result.data;
  }

  update(input: UpdateSettingsInput): Settings {
    const next = settingsSchema.parse({ ...this.get(), ...input.patch });
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`,
      )
      .run(SETTINGS_KEY, JSON.stringify(next), this.now().toISOString());
    return next;
  }
}
