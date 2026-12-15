import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '@main/db/migrations';
import { noopLogger } from '@main/logging/logger';
import type { AccountMonitor } from '@shared/schemas';
import { UsageService } from '@main/services/usage/usage-service';

const ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';

describe('UsageService', () => {
  let db: Database.Database;
  let emitMonitor: ReturnType<typeof vi.fn<(monitor: AccountMonitor) => void>>;
  let currentTime: Date;
  let service: UsageService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO accounts
         (id, name, role, icon, color, group_name, sort_order, created_at, updated_at)
       VALUES (?, 'Uji', '', 'bot', '#7c5cff', NULL, 0, ?, ?)`,
    ).run(ACCOUNT_ID, now, now);
    emitMonitor = vi.fn<(monitor: AccountMonitor) => void>();
    currentTime = new Date(2026, 11, 15, 12, 0, 0);
    service = new UsageService(db, noopLogger, emitMonitor, () => currentTime);
  });

  afterEach(() => {
    db.close();
  });

  it('recordProbe menyimpan sample terbaca dan mengemit monitor', () => {
    const monitor = service.recordProbe(
      ACCOUNT_ID,
      { loginState: 'logged-in', usagePercent: 85 },
      'working',
    );
    expect(monitor).toMatchObject({
      accountId: ACCOUNT_ID,
      loginState: 'logged-in',
      usagePercent: 85,
      usageSource: 'read',
    });
    expect(emitMonitor).toHaveBeenCalledWith(monitor);

    const row = db.prepare('SELECT status, usage_percent, source FROM usage_samples').get() as {
      status: string;
      usage_percent: number;
      source: string;
    };
    expect(row).toEqual({ status: 'working', usage_percent: 85, source: 'read' });
  });

  it('persen null tidak disimpan tetapi state login tetap diperbarui', () => {
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 40 }, 'idle');
    const monitor = service.recordProbe(
      ACCOUNT_ID,
      { loginState: 'logged-out', usagePercent: null },
      'idle',
    );
    expect(monitor.loginState).toBe('logged-out');
    expect(monitor.usagePercent).toBe(40);
    const count = db.prepare('SELECT COUNT(*) AS total FROM usage_samples').get() as {
      total: number;
    };
    expect(count.total).toBe(1);
  });

  it('getMonitor default tidak diketahui dan membaca sample terakhir', () => {
    expect(service.getMonitor(ACCOUNT_ID)).toEqual({
      accountId: ACCOUNT_ID,
      loginState: 'unknown',
      usagePercent: null,
      usageSource: null,
      updatedAt: null,
    });

    const fresh = new UsageService(db, noopLogger, vi.fn(), () => currentTime);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 55 }, 'idle');
    expect(fresh.getMonitor(ACCOUNT_ID).usagePercent).toBe(55);
    expect(service.listMonitors([ACCOUNT_ID])).toHaveLength(1);
  });

  it('getHistory mengagregasi per hari lokal urut naik', () => {
    currentTime = new Date(2026, 11, 14, 10, 0, 0);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 20 }, 'idle');
    currentTime = new Date(2026, 11, 15, 9, 0, 0);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 40 }, 'idle');
    currentTime = new Date(2026, 11, 15, 15, 0, 0);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 60 }, 'idle');

    expect(service.getHistory(ACCOUNT_ID, 30)).toEqual([
      { day: '2026-12-14', averagePercent: 20, maxPercent: 20, samples: 1 },
      { day: '2026-12-15', averagePercent: 50, maxPercent: 60, samples: 2 },
    ]);
  });

  it('retensi menghapus sample lebih tua dari 90 hari', () => {
    currentTime = new Date(2026, 7, 1, 12, 0, 0);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 10 }, 'idle');
    currentTime = new Date(2026, 11, 15, 12, 0, 0);
    service.recordProbe(ACCOUNT_ID, { loginState: 'logged-in', usagePercent: 20 }, 'idle');

    const rows = db
      .prepare('SELECT usage_percent FROM usage_samples ORDER BY sampled_at')
      .all() as { usage_percent: number }[];
    expect(rows).toEqual([{ usage_percent: 20 }]);
  });
});
