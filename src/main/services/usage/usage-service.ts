import type Database from 'better-sqlite3';
import type { AccountMonitor, LoginState, UsageHistoryPoint } from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

export interface ProbeRecordInput {
  loginState: LoginState;
  usagePercent: number | null;
}

const RETENTION_DAYS = 90;

/** Status sample yang diizinkan skema tabel usage_samples. */
function sampleStatus(loginState: LoginState, viewStatus: string): string {
  if (loginState === 'logged-out') {
    return 'not-logged-in';
  }
  if (viewStatus === 'working') {
    return 'working';
  }
  if (viewStatus === 'error' || viewStatus === 'offline') {
    return 'error';
  }
  if (loginState === 'logged-in') {
    return 'idle';
  }
  return 'unknown';
}

interface SampleRow {
  sampled_at: string;
  usage_percent: number | null;
  source: 'read' | 'estimate';
}

/**
 * Menyimpan riwayat pemakaian yang terbaca dari halaman dan menyediakan
 * state monitor per akun. Hanya angka dan status yang disimpan, tidak
 * pernah isi percakapan.
 */
export class UsageService {
  private readonly lastKnown = new Map<string, AccountMonitor>();

  constructor(
    private readonly db: Database.Database,
    private readonly logger: Logger,
    private readonly emitMonitor: (monitor: AccountMonitor) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  recordProbe(accountId: string, result: ProbeRecordInput, viewStatus: string): AccountMonitor {
    const sampledAt = this.now();

    if (result.usagePercent !== null) {
      this.db
        .prepare(
          `INSERT INTO usage_samples
             (account_id, sampled_at, status, usage_percent, source)
           VALUES (?, ?, ?, ?, 'read')`,
        )
        .run(
          accountId,
          sampledAt.toISOString(),
          sampleStatus(result.loginState, viewStatus),
          result.usagePercent,
        );
      this.pruneOldSamples(sampledAt);
    }

    const previous = this.lastKnown.get(accountId);
    const monitor: AccountMonitor = {
      accountId,
      loginState: result.loginState,
      usagePercent: result.usagePercent ?? previous?.usagePercent ?? null,
      usageSource: result.usagePercent !== null ? 'read' : (previous?.usageSource ?? null),
      updatedAt: sampledAt.toISOString(),
    };
    this.lastKnown.set(accountId, monitor);
    this.emitMonitor(monitor);
    return monitor;
  }

  getMonitor(accountId: string): AccountMonitor {
    const known = this.lastKnown.get(accountId);
    if (known) {
      return known;
    }
    const row = this.db
      .prepare(
        `SELECT sampled_at, usage_percent, source FROM usage_samples
         WHERE account_id = ? ORDER BY sampled_at DESC, id DESC LIMIT 1`,
      )
      .get(accountId) as SampleRow | undefined;
    const monitor: AccountMonitor = {
      accountId,
      loginState: 'unknown',
      usagePercent: row?.usage_percent ?? null,
      usageSource: row ? row.source : null,
      updatedAt: row?.sampled_at ?? null,
    };
    this.lastKnown.set(accountId, monitor);
    return monitor;
  }

  listMonitors(accountIds: readonly string[]): AccountMonitor[] {
    return accountIds.map((accountId) => this.getMonitor(accountId));
  }

  /** Agregasi harian menurut tanggal lokal pengguna, urut naik. */
  getHistory(accountId: string, days: number): UsageHistoryPoint[] {
    const since = new Date(this.now());
    since.setDate(since.getDate() - (days - 1));
    since.setHours(0, 0, 0, 0);

    const rows = this.db
      .prepare(
        `SELECT sampled_at, usage_percent FROM usage_samples
         WHERE account_id = ? AND sampled_at >= ? AND usage_percent IS NOT NULL
         ORDER BY sampled_at ASC`,
      )
      .all(accountId, since.toISOString()) as {
      sampled_at: string;
      usage_percent: number;
    }[];

    const byDay = new Map<string, number[]>();
    for (const row of rows) {
      const day = localDayString(new Date(row.sampled_at));
      const bucket = byDay.get(day) ?? [];
      bucket.push(row.usage_percent);
      byDay.set(day, bucket);
    }

    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, values]) => ({
        day,
        averagePercent: values.reduce((sum, value) => sum + value, 0) / values.length,
        maxPercent: Math.max(...values),
        samples: values.length,
      }));
  }

  private pruneOldSamples(now: Date): void {
    const cutoff = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const result = this.db
      .prepare('DELETE FROM usage_samples WHERE sampled_at < ?')
      .run(cutoff.toISOString());
    if (result.changes > 0) {
      this.logger.info('Sample pemakaian lama dibersihkan', {
        removed: result.changes,
        retentionDays: RETENTION_DAYS,
      });
    }
  }
}

function localDayString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
