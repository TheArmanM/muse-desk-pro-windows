import { existsSync, mkdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { Logger } from '@main/logging/logger';

/** Bagian Electron DownloadItem yang dipakai layanan ini. */
export interface DownloadItemLike {
  getFilename(): string;
  setSavePath(path: string): void;
  on(
    event: 'done',
    listener: (event: unknown, state: 'completed' | 'cancelled' | 'interrupted') => void,
  ): void;
}

export interface DownloadSessionLike {
  on(event: 'will-download', listener: (event: unknown, item: DownloadItemLike) => void): void;
}

export interface DownloadCompletedInfo {
  filename: string;
  savePath: string;
  success: boolean;
}

/**
 * Membersihkan nama file unduhan: membuang path, karakter ilegal Windows,
 * nama perangkat terlarang, dan titik/spasi di akhir.
 */
export function sanitizeFilename(rawFilename: string): string {
  const base = basename(rawFilename.replace(/\\/g, '/'));
  let cleaned = base
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\p{Cc}/gu, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!cleaned) {
    cleaned = 'unduhan';
  }
  const stem = cleaned.slice(0, cleaned.length - extname(cleaned).length);
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned.slice(0, 200);
}

/** Path unik di folder tujuan; tidak pernah menimpa file yang ada. */
export function uniqueDownloadPath(
  directory: string,
  filename: string,
  exists: (path: string) => boolean = existsSync,
): string {
  const extension = extname(filename);
  const stem = filename.slice(0, filename.length - extension.length);
  let candidate = join(directory, filename);
  let counter = 1;
  while (exists(candidate)) {
    candidate = join(directory, `${stem} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

/**
 * Unduhan dari view akun disimpan ke folder Downloads pengguna dengan nama
 * unik yang disanitasi. Tidak pernah menimpa file dan tidak menampilkan
 * dialog yang dapat dibajak halaman.
 */
export class DownloadsService {
  constructor(
    private readonly downloadsDir: string,
    private readonly logger: Logger,
    private readonly onCompleted: (info: DownloadCompletedInfo) => void,
  ) {}

  attach(session: DownloadSessionLike): void {
    session.on('will-download', (_event, item) => {
      mkdirSync(this.downloadsDir, { recursive: true });
      const filename = sanitizeFilename(item.getFilename());
      const savePath = uniqueDownloadPath(this.downloadsDir, filename);
      item.setSavePath(savePath);
      item.on('done', (_doneEvent, state) => {
        const success = state === 'completed';
        this.logger.info('Unduhan selesai diproses', { filename, state });
        this.onCompleted({ filename, savePath, success });
      });
    });
  }
}
