import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { DATABASE_FILENAME, openDatabase } from '@main/db/database';
import { runMigrations } from '@main/db/migrations';
import { createIpcHandlers } from '@main/ipc/handlers';
import {
  registerIpcHandlers,
  type IpcEventLike,
  type IpcHandlers,
  type IpcMainLike,
} from '@main/ipc/register';
import { noopLogger } from '@main/logging/logger';
import { resolveAppProtocolPath } from '@main/security/app-protocol';
import { isTrustedSenderUrl } from '@main/security/ipc-guard';
import { AccountsService } from '@main/services/accounts-service';
import { SessionService, type PartitionSession } from '@main/services/session-service';
import { SettingsService } from '@main/services/settings-service';
import { WindowStateService } from '@main/services/window-state-service';
import { ipcContract } from '@shared/ipc-contract';
import { DEFAULT_SETTINGS, type Result } from '@shared/schemas';

const MISSING_ID = '00000000-0000-4000-8000-000000000099';

function fakePartitionSession(): PartitionSession {
  return {
    on: vi.fn(),
    clearStorageData: vi.fn(async () => undefined),
    clearCache: vi.fn(async () => undefined),
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
  };
}

function setupIpc() {
  const db = new Database(':memory:');
  runMigrations(db);
  const handlers = createIpcHandlers({
    accounts: new AccountsService(db),
    settings: new SettingsService(db, noopLogger),
    sessions: new SessionService(fakePartitionSession, noopLogger),
    logger: noopLogger,
    appVersion: '0.1.0-test',
    databaseRecovered: true,
    emitAccountsChanged: vi.fn(),
    emitSettingsChanged: vi.fn(),
    views: {
      getState: (accountId: string) => ({
        accountId,
        status: 'not-created' as const,
        isActive: false,
        canGoBack: false,
        canGoForward: false,
        zoomFactor: 1,
        host: null,
        certificateWarning: false,
        blockedHost: null,
      }),
      select: vi.fn(() => null),
      setBounds: vi.fn(),
      navigate: vi.fn(() => null),
      zoom: vi.fn(() => null),
      hibernate: vi.fn(),
      setOverlay: vi.fn(async () => ({ snapshotDataUrl: null })),
      destroyAccount: vi.fn(),
    } as never,
    usage: {
      listMonitors: () => [],
      getHistory: () => [],
    } as never,
    network: { getStatus: vi.fn(async () => ({})) } as never,
    updater: {
      getState: () => ({}),
      check: vi.fn(async () => ({})),
      download: vi.fn(async () => ({})),
      install: () => ({}),
    } as never,
    exportMetadata: vi.fn(async () => ({ cancelled: true, accountsAffected: 0, message: null })),
    importMetadata: vi.fn(async () => ({ cancelled: true, accountsAffected: 0, message: null })),
    importLegacyAccounts: vi.fn(async () => ({
      cancelled: true,
      accountsAffected: 0,
      message: null,
    })),
    openLogsFolder: vi.fn(async () => ({ opened: true })),
    exportDiagnostics: vi.fn(async () => ({
      cancelled: true,
      accountsAffected: 0,
      message: null,
    })),
  });
  const listeners = new Map<string, (event: IpcEventLike, input: unknown) => Promise<unknown>>();
  const ipcMain: IpcMainLike = {
    handle: (channel, listener) => listeners.set(channel, listener),
  };
  registerIpcHandlers(ipcMain, handlers, noopLogger, 'http://localhost:5173/');
  const event: IpcEventLike = {
    senderFrame: { url: 'app://renderer/index.html' },
  };
  return async <T>(channel: string, input: unknown): Promise<Result<T>> =>
    (await listeners.get(channel)!(event, input)) as Result<T>;
}

describe('kasus tepi IPC', () => {
  it('getSettings, clearSession sukses, dan error domain terpetakan', async () => {
    const call = setupIpc();
    const settings = await call(ipcContract.getSettings.channel, {});
    expect(settings.ok).toBe(true);

    const created = await call<{ id: string }>(ipcContract.createAccount.channel, { name: 'Satu' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const cleared = await call(ipcContract.clearSession.channel, {
      id: created.data.id,
    });
    expect(cleared.ok).toBe(true);

    const missingUpdate = await call(ipcContract.updateAccount.channel, {
      id: MISSING_ID,
      patch: { name: 'Hantu' },
    });
    expect(!missingUpdate.ok && missingUpdate.error.code).toBe('NOT_FOUND');

    const missingDelete = await call(ipcContract.deleteAccount.channel, {
      id: MISSING_ID,
    });
    expect(!missingDelete.ok && missingDelete.error.code).toBe('NOT_FOUND');

    const conflict = await call(ipcContract.reorderAccounts.channel, {
      orderedIds: [],
    });
    expect(!conflict.ok && conflict.error.code).toBe('CONFLICT');
  });

  it('error tak terduga handler menjadi INTERNAL tanpa membocorkan detail', async () => {
    const throwing = Object.fromEntries(
      Object.keys(ipcContract).map((name) => [
        name,
        () => {
          throw new Error('detail rahasia internal');
        },
      ]),
    ) as unknown as IpcHandlers;
    const listeners = new Map<string, (event: IpcEventLike, input: unknown) => Promise<unknown>>();
    registerIpcHandlers(
      { handle: (channel, listener) => listeners.set(channel, listener) },
      throwing,
      noopLogger,
      null,
    );
    const result = (await listeners.get(ipcContract.listAccounts.channel)!(
      { senderFrame: { url: 'app://renderer/index.html' } },
      {},
    )) as Result<unknown>;
    expect(result).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'Terjadi kesalahan internal' },
    });
  });
});

describe('kasus tepi layanan dan keamanan', () => {
  it('setting dengan skema tidak valid memakai bawaan tanpa menimpa', () => {
    const db = new Database(':memory:');
    runMigrations(db);
    db.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('app-settings', ?, ?)",
    ).run(JSON.stringify({ theme: 'pelangi' }), new Date().toISOString());
    expect(new SettingsService(db, noopLogger).get()).toEqual(DEFAULT_SETTINGS);
    db.close();
  });

  it('URL tidak valid ditolak protokol dan guard IPC', () => {
    expect(resolveAppProtocolPath('/tmp/renderer', '::bukan url')).toBeNull();
    expect(resolveAppProtocolPath('/tmp/renderer', 'app://renderer/%E0%A4%A')).toBeNull();
    expect(isTrustedSenderUrl('::bukan url', null)).toBe(false);
    expect(isTrustedSenderUrl('app://renderer/index.html', '::dev rusak')).toBe(true);
    expect(isTrustedSenderUrl('https://muse.ai/', '::dev rusak')).toBe(false);
  });

  it('permintaan izin tanpa URL valid ditolak', () => {
    let requestHandler: Parameters<PartitionSession['setPermissionRequestHandler']>[0] = null;
    const session: PartitionSession = {
      ...fakePartitionSession(),
      setPermissionRequestHandler: (handler) => {
        requestHandler = handler;
      },
    };
    new SessionService(() => session, noopLogger).getSession(
      '00000000-0000-4000-8000-000000000001',
    );
    const callback = vi.fn();
    requestHandler!(null, 'notifications', callback, {});
    expect(callback).toHaveBeenCalledWith(false);
    requestHandler!(null, 'notifications', callback, {
      requestingUrl: '::rusak',
    });
    expect(callback).toHaveBeenLastCalledWith(false);
  });

  it('flush window state tanpa pending tidak menulis file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-deck-edge-'));
    try {
      const service = new WindowStateService(dir, noopLogger);
      service.flush();
      writeFileSync(join(dir, 'window-state.json'), JSON.stringify({ width: 10 }));
      expect(service.load().width).toBe(1280);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('pemulihan korup berulang pada timestamp sama tidak menimpa file korup lama', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-deck-corrupt-'));
    const now = new Date('2026-12-15T01:02:03.000Z');
    try {
      writeFileSync(join(dir, DATABASE_FILENAME), 'rusak pertama');
      const first = openDatabase(dir, noopLogger, now);
      first.db.close();

      writeFileSync(join(dir, DATABASE_FILENAME), 'rusak kedua');
      const second = openDatabase(dir, noopLogger, now);
      second.db.close();

      expect(first.recoveredCorruptPath).not.toBe(second.recoveredCorruptPath);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
