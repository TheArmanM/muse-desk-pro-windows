import { accountIdSchema } from '@shared/schemas';
import { HOME_ORIGIN } from '@shared/constants';
import { isAllowedOrigin, isPermissionAllowed } from '@main/security/permissions';
import type { DownloadSessionLike } from './downloads-service';
import type { Logger } from '@main/logging/logger';

/** Bagian Electron Session yang dipakai layanan ini (untuk dependency injection). */
export interface PartitionSession extends DownloadSessionLike {
  clearStorageData(): Promise<void>;
  clearCache(): Promise<void>;
  setPermissionRequestHandler(
    handler:
      | ((
          webContents: unknown,
          permission: string,
          callback: (granted: boolean) => void,
          details: { requestingUrl?: string },
        ) => void)
      | null,
  ): void;
  setPermissionCheckHandler(
    handler:
      ((webContents: unknown, permission: string, requestingOrigin: string) => boolean) | null,
  ): void;
}

export type PartitionSessionFactory = (partition: string) => PartitionSession;

export function partitionNameForAccount(accountId: string): string {
  const parsed = accountIdSchema.safeParse(accountId);
  if (!parsed.success) {
    throw new Error('ID akun bukan UUID yang valid');
  }
  return `persist:acc-${parsed.data}`;
}

/**
 * Mengelola partisi Chromium persisten per akun.
 * Login selalu terjadi di halaman resmi Muse di dalam partisi akun;
 * aplikasi tidak pernah membaca atau menyimpan password.
 */
export interface SessionServiceOptions {
  /** Konfirmasi pengguna untuk izin media, per akun. */
  confirmMedia?: (accountId: string) => Promise<boolean>;
  /** Dipanggil sekali per partisi, misalnya untuk memasang handler unduhan. */
  onPartitionReady?: (session: PartitionSession, accountId: string) => void;
}

export class SessionService {
  private readonly configuredPartitions = new Set<string>();
  private readonly mediaDecisions = new Map<string, boolean>();

  constructor(
    private readonly sessionFactory: PartitionSessionFactory,
    private readonly logger: Logger,
    private readonly allowedOrigin: string = HOME_ORIGIN,
    private readonly options: SessionServiceOptions = {},
  ) {}

  /** Mengambil sesi partisi akun dan memasang handler izin sekali per partisi. */
  getSession(accountId: string): PartitionSession {
    const partition = partitionNameForAccount(accountId);
    const partitionSession = this.sessionFactory(partition);
    if (!this.configuredPartitions.has(partition)) {
      this.configurePermissions(partitionSession, accountId);
      this.options.onPartitionReady?.(partitionSession, accountId);
      this.configuredPartitions.add(partition);
    }
    return partitionSession;
  }

  /** Mengeluarkan sesi: membersihkan cookie dan storage satu akun saja. */
  async clearSession(accountId: string): Promise<void> {
    const partitionSession = this.getSession(accountId);
    await partitionSession.clearStorageData();
    await partitionSession.clearCache();
    this.logger.info('Sesi akun dibersihkan', { accountId });
  }

  private configurePermissions(partitionSession: PartitionSession, accountId: string): void {
    partitionSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
      const origin = originOf(details.requestingUrl);
      if (permission === 'media') {
        void this.decideMedia(accountId, origin).then(callback);
        return;
      }
      callback(isPermissionAllowed(permission, origin, this.allowedOrigin));
    });
    partitionSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
      if (permission === 'media') {
        return (
          isAllowedOrigin(requestingOrigin, this.allowedOrigin) &&
          this.mediaDecisions.get(accountId) === true
        );
      }
      return isPermissionAllowed(permission, requestingOrigin, this.allowedOrigin);
    });
  }

  private async decideMedia(accountId: string, requestingOrigin: string | null): Promise<boolean> {
    if (!isAllowedOrigin(requestingOrigin, this.allowedOrigin)) {
      return false;
    }
    const remembered = this.mediaDecisions.get(accountId);
    if (remembered !== undefined) {
      return remembered;
    }
    if (!this.options.confirmMedia) {
      return false;
    }
    const granted = await this.options.confirmMedia(accountId);
    this.mediaDecisions.set(accountId, granted);
    this.logger.info('Keputusan izin media per akun', { accountId, granted });
    return granted;
  }
}

function originOf(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
