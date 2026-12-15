import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import { decideNavigation, isRedirectAllowed } from '@main/security/navigation-policy';
import {
  DownloadsService,
  sanitizeFilename,
  uniqueDownloadPath,
  type DownloadItemLike,
} from '@main/services/downloads-service';

describe('decideNavigation', () => {
  const home = 'https://muse.ai';

  it('mengizinkan host Muse dan SSO', () => {
    expect(decideNavigation('https://muse.ai/chat', home)).toEqual({ action: 'allow' });
    expect(decideNavigation('https://auth.muse.ai/login', home)).toEqual({
      action: 'allow',
    });
    expect(decideNavigation('https://www.meta.com/login', home)).toEqual({
      action: 'allow',
    });
    // Redirect kanonis dan subdomain pihak pertama Muse harus lolos,
    // kalau tidak view berhenti di halaman putih.
    expect(decideNavigation('https://www.muse.ai/', home)).toEqual({ action: 'allow' });
    expect(isRedirectAllowed('https://www.muse.ai/', home)).toBe(true);
    expect(decideNavigation('https://muse.ai.evil.example/', home).action).toBe('open-external');
  });

  it('host lain dibuka eksternal, skema non-http ditolak', () => {
    expect(decideNavigation('https://contoh.example/', home)).toEqual({
      action: 'open-external',
      url: 'https://contoh.example/',
    });
    expect(decideNavigation('http://muse.ai/', home).action).toBe('open-external');
    expect(decideNavigation('file:///etc/passwd', home)).toEqual({ action: 'deny' });
    expect(decideNavigation('javascript:alert(1)', home)).toEqual({ action: 'deny' });
    expect(decideNavigation('::rusak', home)).toEqual({ action: 'deny' });
  });

  it('host pelacak dikenal ditolak diam-diam, bukan dibuka eksternal', () => {
    expect(decideNavigation('https://12919106.fls.doubleclick.net/activityi;src=1', home)).toEqual({
      action: 'deny-silent',
    });
    expect(decideNavigation('https://www.googletagmanager.com/gtm.js', home)).toEqual({
      action: 'deny-silent',
    });
    expect(decideNavigation('http://connect.facebook.net/en_US/fbevents.js', home)).toEqual({
      action: 'deny-silent',
    });
    expect(isRedirectAllowed('https://12919106.fls.doubleclick.net/', home)).toBe(false);
    // Domain mirip pelacak bukan pelacak: tetap jalur eksternal biasa.
    expect(decideNavigation('https://doubleclick.net.evil.example/', home).action).toBe(
      'open-external',
    );
    expect(decideNavigation('https://evil-doubleclick.net/', home).action).toBe('open-external');
  });

  it('fixture loopback untuk tes diizinkan', () => {
    expect(decideNavigation('http://127.0.0.1:4173/chat', 'http://127.0.0.1:4173/')).toEqual({
      action: 'allow',
    });
  });

  it('redirect hanya untuk allowlist', () => {
    expect(isRedirectAllowed('https://auth.muse.ai/', home)).toBe(true);
    expect(isRedirectAllowed('https://evil.example/', home)).toBe(false);
  });
});

describe('unduhan', () => {
  it('sanitasi nama file Windows', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt');
    expect(sanitizeFilename('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFilename('nama...   ')).toBe('nama');
    expect(sanitizeFilename('')).toBe('unduhan');
  });

  it('path unik tidak menimpa file yang ada', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-deck-dl-'));
    try {
      writeFileSync(join(dir, 'laporan.pdf'), 'lama');
      writeFileSync(join(dir, 'laporan (1).pdf'), 'lama juga');
      expect(uniqueDownloadPath(dir, 'laporan.pdf')).toBe(join(dir, 'laporan (2).pdf'));
      expect(uniqueDownloadPath(dir, 'baru.pdf')).toBe(join(dir, 'baru.pdf'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('will-download menyimpan ke Downloads dengan nama unik dan memberi tahu selesai', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-deck-dl-'));
    try {
      writeFileSync(join(dir, 'hasil.txt'), 'lama');
      const onCompleted = vi.fn();
      const service = new DownloadsService(dir, noopLogger, onCompleted);

      let downloadListener: ((event: unknown, item: DownloadItemLike) => void) | null = null;
      service.attach({
        on: (_event, listener) => {
          downloadListener = listener;
        },
      });

      let doneListener: ((event: unknown, state: 'completed') => void) | null = null;
      const item: DownloadItemLike = {
        getFilename: () => '../hasil.txt',
        setSavePath: vi.fn(),
        on: (_event, listener) => {
          doneListener = listener as typeof doneListener;
        },
      };
      downloadListener!({}, item);
      expect(item.setSavePath).toHaveBeenCalledWith(join(dir, 'hasil (1).txt'));

      doneListener!({}, 'completed');
      expect(onCompleted).toHaveBeenCalledWith({
        filename: 'hasil.txt',
        savePath: join(dir, 'hasil (1).txt'),
        success: true,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
