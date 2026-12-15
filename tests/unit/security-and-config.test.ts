import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveHomeUrl } from '@main/config';
import { mimeTypeForPath, resolveAppProtocolPath } from '@main/security/app-protocol';
import { isTrustedSenderUrl } from '@main/security/ipc-guard';
import { isPermissionAllowed } from '@main/security/permissions';
import { HOME_URL } from '@shared/constants';

describe('resolveHomeUrl', () => {
  it('default adalah konstanta HOME_URL', () => {
    expect(resolveHomeUrl({})).toBe(HOME_URL);
    expect(HOME_URL).toBe('https://muse.ai');
  });

  it('override fixture loopback diizinkan, http publik ditolak', () => {
    expect(resolveHomeUrl({ MUSE_DECK_HOME_URL: 'http://127.0.0.1:4173/' })).toBe(
      'http://127.0.0.1:4173/',
    );
    expect(() => resolveHomeUrl({ MUSE_DECK_HOME_URL: 'http://contoh.invalid/' })).toThrow();
    expect(() => resolveHomeUrl({ MUSE_DECK_HOME_URL: 'bukan url' })).toThrow();
  });
});

describe('resolveAppProtocolPath', () => {
  const root = join('/tmp', 'renderer');

  it('memetakan file dan fallback SPA', () => {
    expect(resolveAppProtocolPath(root, 'app://renderer/index.html')).toBe(
      join(root, 'index.html'),
    );
    expect(resolveAppProtocolPath(root, 'app://renderer/dashboard')).toBe(join(root, 'index.html'));
    expect(resolveAppProtocolPath(root, 'app://renderer/assets/app.js')).toBe(
      join(root, 'assets', 'app.js'),
    );
  });

  it('menolak traversal dan host lain', () => {
    expect(resolveAppProtocolPath(root, 'app://renderer/%2e%2e/%2e%2e/etc/passwd')).toBeNull();
    expect(resolveAppProtocolPath(root, 'app://lain/index.html')).toBeNull();
    expect(resolveAppProtocolPath(root, 'file:///etc/passwd')).toBeNull();
  });

  it('mime type dikenal', () => {
    expect(mimeTypeForPath('index.html')).toContain('text/html');
    expect(mimeTypeForPath('app.js')).toContain('text/javascript');
  });
});

describe('isTrustedSenderUrl', () => {
  it('hanya renderer aplikasi atau origin dev', () => {
    expect(isTrustedSenderUrl('app://renderer/index.html', null)).toBe(true);
    expect(isTrustedSenderUrl('https://muse.ai/', null)).toBe(false);
    expect(isTrustedSenderUrl(null, null)).toBe(false);
    expect(isTrustedSenderUrl('http://localhost:5173/', 'http://localhost:5173/')).toBe(true);
    expect(isTrustedSenderUrl('http://localhost:9999/', 'http://localhost:5173/')).toBe(false);
    // Prefix origin yang mirip tidak boleh lolos: perbandingan origin penuh.
    expect(
      isTrustedSenderUrl('http://localhost:5173.evil.example/', 'http://localhost:5173/'),
    ).toBe(false);
    expect(isTrustedSenderUrl('app://renderer.evil.example/', null)).toBe(false);
  });
});

describe('isPermissionAllowed', () => {
  it('allowlist ketat', () => {
    expect(isPermissionAllowed('notifications', 'https://muse.ai', 'https://muse.ai')).toBe(true);
    expect(isPermissionAllowed('geolocation', 'https://muse.ai', 'https://muse.ai')).toBe(false);
    expect(isPermissionAllowed('notifications', null, 'https://muse.ai')).toBe(false);
  });
});
