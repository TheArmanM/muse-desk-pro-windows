import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { runMigrations } from '@main/db/migrations';
import { createIpcHandlers } from '@main/ipc/handlers';
import { registerIpcHandlers, type IpcEventLike, type IpcMainLike } from '@main/ipc/register';
import { noopLogger } from '@main/logging/logger';
import { AccountsService } from '@main/services/accounts-service';
import { SessionService, type PartitionSession } from '@main/services/session-service';
import { SettingsService } from '@main/services/settings-service';
import { ipcContract } from '@shared/ipc-contract';
import type { Result } from '@shared/schemas';

type Listener = (event: IpcEventLike, input: unknown) => Promise<unknown>;

function setup() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db);

  const fakeSession: PartitionSession = {
    on: vi.fn(),
    clearStorageData: vi.fn(async () => undefined),
    clearCache: vi.fn(async () => undefined),
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
  };

  const emitAccountsChanged = vi.fn();
  const emitSettingsChanged = vi.fn();
  const handlers = createIpcHandlers({
    accounts: new AccountsService(db),
    settings: new SettingsService(db, noopLogger),
    sessions: new SessionService(() => fakeSession, noopLogger),
    logger: noopLogger,
    appVersion: '0.1.0-test',
    databaseRecovered: false,
    emitAccountsChanged,
    emitSettingsChanged,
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

  const listeners = new Map<string, Listener>();
  const ipcMain: IpcMainLike = {
    handle: (channel, listener) => {
      listeners.set(channel, listener);
    },
  };
  registerIpcHandlers(ipcMain, handlers, noopLogger, null);

  const trusted: IpcEventLike = {
    senderFrame: { url: 'app://renderer/index.html' },
  };
  const call = async <T>(
    channel: string,
    input: unknown,
    event: IpcEventLike = trusted,
  ): Promise<Result<T>> => {
    const listener = listeners.get(channel);
    if (!listener) {
      throw new Error(`Kanal tidak terdaftar: ${channel}`);
    }
    return (await listener(event, input)) as Result<T>;
  };

  return { call, fakeSession, emitAccountsChanged, emitSettingsChanged };
}

describe('IPC kontrak', () => {
  it('bootstrap kosong adalah keadaan valid', async () => {
    const { call } = setup();
    const result = await call<{ accounts: unknown[]; settings: { language: string } }>(
      ipcContract.getBootstrap.channel,
      {},
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.accounts).toEqual([]);
      expect(result.data.settings.language).toBe('id');
    }
  });

  it('menolak pengirim yang bukan renderer aplikasi', async () => {
    const { call } = setup();
    const result = await call(
      ipcContract.listAccounts.channel,
      {},
      {
        senderFrame: { url: 'https://muse.ai/' },
      },
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'FORBIDDEN', message: 'Pengirim IPC tidak diizinkan' },
    });

    const noFrame = await call(
      ipcContract.listAccounts.channel,
      {},
      {
        senderFrame: null,
      },
    );
    expect(noFrame.ok).toBe(false);
  });

  it('memvalidasi input dengan zod dan mengembalikan Result', async () => {
    const { call } = setup();
    const result = await call(ipcContract.createAccount.channel, {
      name: '',
      password: 'tidak-boleh-ada',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('VALIDATION');
    }
  });

  it('alur akun lengkap: tambah, edit, urut, hapus membersihkan sesi', async () => {
    const { call, fakeSession, emitAccountsChanged } = setup();

    const created = await call<{ id: string; name: string }>(ipcContract.createAccount.channel, {
      name: 'Kerja',
      role: 'utama',
      icon: 'briefcase',
      color: '#112233',
      groupName: null,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const accountId = created.data.id;

    const updated = await call<{ name: string }>(ipcContract.updateAccount.channel, {
      id: accountId,
      patch: { name: 'Kerja 2' },
    });
    expect(updated.ok && updated.data.name).toBe('Kerja 2');

    const reordered = await call<unknown[]>(ipcContract.reorderAccounts.channel, {
      orderedIds: [accountId],
    });
    expect(reordered.ok).toBe(true);

    const deleted = await call(ipcContract.deleteAccount.channel, {
      id: accountId,
    });
    expect(deleted.ok).toBe(true);
    expect(fakeSession.clearStorageData).toHaveBeenCalledOnce();

    const listed = await call<unknown[]>(ipcContract.listAccounts.channel, {});
    expect(listed.ok && listed.data).toEqual([]);
    expect(emitAccountsChanged).toHaveBeenCalled();
  });

  it('mengeluarkan sesi akun yang tidak ada menghasilkan NOT_FOUND', async () => {
    const { call } = setup();
    const result = await call(ipcContract.clearSession.channel, {
      id: '00000000-0000-4000-8000-000000000099',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NOT_FOUND');
    }
  });

  it('kanal view diteruskan dan akun tidak dikenal ditolak', async () => {
    const { call } = setup();
    const created = await call<{ id: string }>(ipcContract.createAccount.channel, {
      name: 'View',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const bounds = await call(ipcContract.setViewBounds.channel, {
      bounds: { x: 264, y: 49, width: 900, height: 700 },
    });
    expect(bounds.ok).toBe(true);
    expect((await call(ipcContract.navigateView.channel, { action: 'home' })).ok).toBe(true);
    expect((await call(ipcContract.zoomView.channel, { action: 'in' })).ok).toBe(true);
    expect((await call(ipcContract.setOverlay.channel, { open: true })).ok).toBe(true);

    const missing = await call(ipcContract.selectView.channel, {
      accountId: '00000000-0000-4000-8000-000000000099',
    });
    expect(!missing.ok && missing.error.code).toBe('NOT_FOUND');
    const missingHibernate = await call(ipcContract.hibernateView.channel, {
      accountId: '00000000-0000-4000-8000-000000000099',
    });
    expect(!missingHibernate.ok && missingHibernate.error.code).toBe('NOT_FOUND');
  });

  it('kanal monitor, jaringan, update, dan transfer diteruskan', async () => {
    const { call } = setup();
    expect((await call(ipcContract.getMonitors.channel, {})).ok).toBe(true);
    const missingHistory = await call(ipcContract.getUsageHistory.channel, {
      accountId: '00000000-0000-4000-8000-000000000099',
      days: 30,
    });
    expect(!missingHistory.ok && missingHistory.error.code).toBe('NOT_FOUND');
    expect((await call(ipcContract.exportMetadata.channel, {})).ok).toBe(true);
    expect((await call(ipcContract.importMetadata.channel, {})).ok).toBe(true);
    expect((await call(ipcContract.importLegacyAccounts.channel, {})).ok).toBe(true);
    expect((await call(ipcContract.openLogsFolder.channel, {})).ok).toBe(true);
    expect((await call(ipcContract.exportDiagnostics.channel, {})).ok).toBe(true);
  });

  it('update setting mengirim delta setting', async () => {
    const { call, emitSettingsChanged } = setup();
    const result = await call<{ displayName: string | null }>(ipcContract.updateSettings.channel, {
      patch: { displayName: 'mugi' },
    });
    expect(result.ok && result.data.displayName).toBe('mugi');
    expect(emitSettingsChanged).toHaveBeenCalledOnce();
  });
});
