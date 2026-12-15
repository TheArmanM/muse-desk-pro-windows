import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { runMigrations } from '@main/db/migrations';
import { noopLogger } from '@main/logging/logger';
import { SettingsService } from '@main/services/settings-service';
import { DEFAULT_SETTINGS } from '@shared/schemas';

function createService(): { db: Database.Database; service: SettingsService } {
  const db = new Database(':memory:');
  runMigrations(db);
  return { db, service: new SettingsService(db, noopLogger) };
}

describe('SettingsService', () => {
  it('mengembalikan bawaan tanpa nama tampilan bawaan', () => {
    const { service } = createService();
    expect(service.get()).toEqual(DEFAULT_SETTINGS);
    expect(service.get().displayName).toBeNull();
    expect(service.get().language).toBe('id');
    expect(service.get().publicIpLookupEnabled).toBe(false);
  });

  it('menyimpan dan membaca ulang perubahan', () => {
    const { db, service } = createService();
    const updated = service.update({
      patch: { displayName: 'mugi', theme: 'dark', hibernateAfterMinutes: 30 },
    });
    expect(updated.displayName).toBe('mugi');
    expect(new SettingsService(db, noopLogger).get()).toEqual(updated);
  });

  it('tidak menimpa baris korup saat membaca', () => {
    const { db, service } = createService();
    db.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('app-settings', ?, ?)",
    ).run('{bukan json', new Date().toISOString());

    expect(service.get()).toEqual(DEFAULT_SETTINGS);
    const row = db.prepare("SELECT value_json FROM settings WHERE key = 'app-settings'").get() as {
      value_json: string;
    };
    expect(row.value_json).toBe('{bukan json');
  });
});
