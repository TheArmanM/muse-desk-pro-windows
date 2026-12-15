import type { UpdateState } from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

/** Bagian electron-updater yang dipakai layanan ini (untuk dependency injection). */
export interface AutoUpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  channel: string | null;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(): void;
  on(event: string, listener: (...args: never[]) => void): void;
}

export interface UpdaterServiceDependencies {
  updater: AutoUpdaterLike | null;
  currentVersion: string;
  isPackaged: boolean;
  getChannel: () => 'stable' | 'beta';
  logger: Logger;
  emitState: (state: UpdateState) => void;
}

const MAX_RELEASE_NOTES_LENGTH = 4000;

interface UpdateInfoLike {
  version?: unknown;
  releaseNotes?: unknown;
}

/**
 * Membungkus electron-updater dengan state yang aman dikirim ke renderer.
 *
 * Unduhan hanya berjalan atas persetujuan pengguna (autoDownload mati),
 * tetapi pembaruan yang sudah terunduh dipasang saat aplikasi keluar.
 * Semua error menjadi status 'error' pada state; tidak ada yang dilempar
 * ke pemanggil IPC. Integritas unduhan diverifikasi electron-updater
 * terhadap sha512 di latest.yml sebelum status 'downloaded'.
 */
export class UpdaterService {
  private state: UpdateState;

  constructor(private readonly deps: UpdaterServiceDependencies) {
    this.state = {
      status: this.enabled ? 'idle' : 'disabled',
      currentVersion: deps.currentVersion,
      availableVersion: null,
      releaseNotes: null,
      progressPercent: null,
      errorMessage: null,
      channel: deps.getChannel(),
    };

    const updater = deps.updater;
    if (this.enabled && updater) {
      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = true;
      this.applyChannel();
      this.wireEvents(updater);
    }
  }

  private get enabled(): boolean {
    return this.deps.isPackaged && this.deps.updater !== null;
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  /** Menerapkan kanal dari setting ke updater dan state. */
  applyChannel(): void {
    const channel = this.deps.getChannel();
    const updater = this.deps.updater;
    if (updater) {
      if (channel === 'beta') {
        updater.allowPrerelease = true;
        updater.channel = 'beta';
      } else {
        updater.allowPrerelease = false;
        updater.channel = 'latest';
      }
    }
    this.setState({ channel });
  }

  async check(): Promise<UpdateState> {
    if (!this.enabled || !this.deps.updater) {
      return this.getState();
    }
    this.applyChannel();
    this.setState({ status: 'checking', errorMessage: null });
    try {
      await this.deps.updater.checkForUpdates();
    } catch (error) {
      this.fail('Pemeriksaan pembaruan gagal', error);
    }
    return this.getState();
  }

  async download(): Promise<UpdateState> {
    if (!this.enabled || !this.deps.updater) {
      return this.getState();
    }
    if (this.state.status !== 'available') {
      return this.getState();
    }
    this.setState({ status: 'downloading', progressPercent: 0, errorMessage: null });
    try {
      await this.deps.updater.downloadUpdate();
    } catch (error) {
      this.fail('Unduhan pembaruan gagal', error);
    }
    return this.getState();
  }

  install(): UpdateState {
    if (!this.enabled || !this.deps.updater) {
      return this.getState();
    }
    if (this.state.status !== 'downloaded') {
      return this.getState();
    }
    try {
      this.deps.updater.quitAndInstall();
    } catch (error) {
      this.fail('Pemasangan pembaruan gagal', error);
    }
    return this.getState();
  }

  private wireEvents(updater: AutoUpdaterLike): void {
    updater.on('checking-for-update', () => {
      this.setState({ status: 'checking', errorMessage: null });
    });

    updater.on('update-available', (info: UpdateInfoLike) => {
      const version = typeof info?.version === 'string' ? info.version : null;
      this.deps.logger.info('Pembaruan tersedia', { version });
      this.setState({
        status: 'available',
        availableVersion: version,
        releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
        progressPercent: null,
        errorMessage: null,
      });
    });

    updater.on('update-not-available', () => {
      this.setState({
        status: 'not-available',
        availableVersion: null,
        releaseNotes: null,
        progressPercent: null,
        errorMessage: null,
      });
    });

    updater.on('download-progress', (progress: { percent?: unknown }) => {
      const percent =
        typeof progress?.percent === 'number' && Number.isFinite(progress.percent)
          ? Math.min(100, Math.max(0, progress.percent))
          : null;
      this.setState({ status: 'downloading', progressPercent: percent });
    });

    updater.on('update-downloaded', (info: UpdateInfoLike) => {
      const version =
        typeof info?.version === 'string' ? info.version : this.state.availableVersion;
      this.deps.logger.info('Pembaruan selesai diunduh', { version });
      this.setState({
        status: 'downloaded',
        availableVersion: version,
        releaseNotes: normalizeReleaseNotes(info?.releaseNotes) ?? this.state.releaseNotes,
        progressPercent: 100,
        errorMessage: null,
      });
    });

    updater.on('error', (error: unknown) => {
      this.fail('Pembaruan gagal', error);
    });
  }

  private fail(context: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.deps.logger.error(context, { error: message });
    this.setState({ status: 'error', errorMessage: message, progressPercent: null });
  }

  private setState(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.emitState(this.getState());
  }
}

function normalizeReleaseNotes(raw: unknown): string | null {
  let text: string | null = null;
  if (typeof raw === 'string') {
    text = raw;
  } else if (Array.isArray(raw)) {
    const parts = raw
      .map((entry) => {
        if (typeof entry === 'string') {
          return entry;
        }
        if (typeof entry === 'object' && entry !== null && 'note' in entry) {
          const note = (entry as { note: unknown }).note;
          return typeof note === 'string' ? note : '';
        }
        return '';
      })
      .filter((part) => part.length > 0);
    text = parts.length > 0 ? parts.join('\n\n') : null;
  }
  if (!text) {
    return null;
  }
  return text.slice(0, MAX_RELEASE_NOTES_LENGTH);
}
