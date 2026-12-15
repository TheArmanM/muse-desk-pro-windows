import { describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import { UpdaterService, type AutoUpdaterLike } from '@main/services/updater/updater-service';

function fakeUpdater(): AutoUpdaterLike & {
  emit: (event: string, ...args: unknown[]) => void;
} {
  const listeners = new Map<string, (...args: never[]) => void>();
  return {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    allowPrerelease: false,
    channel: null,
    checkForUpdates: vi.fn(async () => undefined),
    downloadUpdate: vi.fn(async () => undefined),
    quitAndInstall: vi.fn(),
    on: (event, listener) => {
      listeners.set(event, listener);
    },
    emit: (event, ...args) => {
      const listener = listeners.get(event) as ((...listenerArgs: unknown[]) => void) | undefined;
      listener?.(...args);
    },
  };
}

describe('UpdaterService', () => {
  it('disabled saat tidak packaged atau updater null', async () => {
    const updater = fakeUpdater();
    const service = new UpdaterService({
      updater,
      currentVersion: '0.1.0',
      isPackaged: false,
      getChannel: () => 'stable',
      logger: noopLogger,
      emitState: vi.fn(),
    });
    expect(service.getState().status).toBe('disabled');
    expect((await service.check()).status).toBe('disabled');
    expect(updater.checkForUpdates).not.toHaveBeenCalled();

    const nullService = new UpdaterService({
      updater: null,
      currentVersion: '0.1.0',
      isPackaged: true,
      getChannel: () => 'stable',
      logger: noopLogger,
      emitState: vi.fn(),
    });
    expect(nullService.getState().status).toBe('disabled');
  });

  it('kanal beta mengaktifkan prerelease, stable memakai latest', () => {
    const updater = fakeUpdater();
    let channel: 'stable' | 'beta' = 'beta';
    const service = new UpdaterService({
      updater,
      currentVersion: '0.1.0',
      isPackaged: true,
      getChannel: () => channel,
      logger: noopLogger,
      emitState: vi.fn(),
    });
    expect(updater.allowPrerelease).toBe(true);
    expect(updater.channel).toBe('beta');
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(service.getState().channel).toBe('beta');

    channel = 'stable';
    service.applyChannel();
    expect(updater.allowPrerelease).toBe(false);
    expect(updater.channel).toBe('latest');
    expect(service.getState().channel).toBe('stable');
  });

  it('alur available, download, downloaded, install', async () => {
    const updater = fakeUpdater();
    const emitState = vi.fn();
    const service = new UpdaterService({
      updater,
      currentVersion: '0.1.0',
      isPackaged: true,
      getChannel: () => 'stable',
      logger: noopLogger,
      emitState,
    });

    await service.check();
    expect(updater.checkForUpdates).toHaveBeenCalledOnce();
    expect(service.getState().status).toBe('checking');

    updater.emit('update-available', {
      version: '0.2.0',
      releaseNotes: [{ note: 'Fitur baru' }, { note: 'Perbaikan' }],
    });
    expect(service.getState().status).toBe('available');
    expect(service.getState().availableVersion).toBe('0.2.0');
    expect(service.getState().releaseNotes).toContain('Fitur baru');

    await service.download();
    expect(updater.downloadUpdate).toHaveBeenCalledOnce();
    updater.emit('download-progress', { percent: 42.5 });
    expect(service.getState().progressPercent).toBe(42.5);

    updater.emit('update-downloaded', { version: '0.2.0' });
    expect(service.getState().status).toBe('downloaded');
    expect(service.getState().progressPercent).toBe(100);

    service.install();
    expect(updater.quitAndInstall).toHaveBeenCalledOnce();
    expect(emitState).toHaveBeenCalled();
  });

  it('error menjadi state, tidak dilempar', async () => {
    const updater = fakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      throw new Error('jaringan putus');
    });
    const service = new UpdaterService({
      updater,
      currentVersion: '0.1.0',
      isPackaged: true,
      getChannel: () => 'stable',
      logger: noopLogger,
      emitState: vi.fn(),
    });
    const state = await service.check();
    expect(state.status).toBe('error');
    expect(state.errorMessage).toContain('jaringan putus');

    updater.emit('error', new Error('gagal verifikasi'));
    expect(service.getState().errorMessage).toContain('gagal verifikasi');
  });

  it('release notes dibatasi 4000 karakter dan not-available bersih', () => {
    const updater = fakeUpdater();
    const service = new UpdaterService({
      updater,
      currentVersion: '0.1.0',
      isPackaged: true,
      getChannel: () => 'stable',
      logger: noopLogger,
      emitState: vi.fn(),
    });
    updater.emit('update-available', {
      version: '0.2.0',
      releaseNotes: 'x'.repeat(5000),
    });
    expect(service.getState().releaseNotes).toHaveLength(4000);
    updater.emit('update-not-available', { version: '0.1.0' });
    expect(service.getState().status).toBe('not-available');
    expect(service.getState().availableVersion).toBeNull();
  });
});
