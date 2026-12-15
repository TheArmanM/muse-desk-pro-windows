import { describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import { TrayService, type TrayMenuItem } from '@main/services/tray/tray-service';
import { buildProbeScript, parseProbeResult } from '@main/services/usage/probe-script';
import type { Account } from '@shared/schemas';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Utama',
} as Account;

describe('TrayService', () => {
  it('menu berisi akun dan aksi memilih membuka jendela', () => {
    let menuItems: TrayMenuItem[] = [];
    const tray = {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      on: vi.fn(),
      destroy: vi.fn(),
    };
    const onSelectAccount = vi.fn();
    const onShowWindow = vi.fn();
    const onQuit = vi.fn();
    const service = new TrayService({
      createTray: () => tray,
      buildMenu: (items) => {
        menuItems = items;
        return items;
      },
      listAccounts: () => [account],
      onSelectAccount,
      onShowWindow,
      onQuit,
      logger: noopLogger,
    });
    service.start();
    service.start();
    expect(tray.setToolTip).toHaveBeenCalledWith('Muse Deck Pro');
    expect(menuItems.map((item) => item.label).filter(Boolean)).toEqual([
      'Buka Muse Deck Pro',
      'Utama',
      'Keluar',
    ]);
    menuItems.find((item) => item.label === 'Utama')?.click?.();
    expect(onShowWindow).toHaveBeenCalled();
    expect(onSelectAccount).toHaveBeenCalledWith(account.id);
    menuItems.find((item) => item.label === 'Keluar')?.click?.();
    expect(onQuit).toHaveBeenCalled();
    service.destroy();
    expect(tray.destroy).toHaveBeenCalled();
  });

  it('kegagalan membuat tray tidak menjatuhkan aplikasi', () => {
    const service = new TrayService({
      createTray: () => {
        throw new Error('tidak ada tray');
      },
      buildMenu: (items) => items,
      listAccounts: () => [],
      onSelectAccount: vi.fn(),
      onShowWindow: vi.fn(),
      onQuit: vi.fn(),
      logger: noopLogger,
    });
    expect(() => service.start()).not.toThrow();
    expect(() => service.refreshMenu()).not.toThrow();
  });
});

describe('probe script', () => {
  it('skrip memakai MutationObserver dan throttle, tanpa mengirim teks', () => {
    const script = buildProbeScript();
    expect(script).toContain('MutationObserver');
    expect(script).toContain('2000');
    expect(script).toContain('loginState');
    expect(script).not.toContain('bodyTextSample');
  });

  it('hasil probe divalidasi', () => {
    expect(parseProbeResult({ loginState: 'logged-in', usagePercent: 42 })).toEqual({
      loginState: 'logged-in',
      usagePercent: 42,
    });
    expect(parseProbeResult({ loginState: 'aneh', usagePercent: 42 })).toBeNull();
    expect(parseProbeResult({ loginState: 'unknown', usagePercent: 999 })).toEqual({
      loginState: 'unknown',
      usagePercent: null,
    });
    expect(parseProbeResult(null)).toBeNull();
  });
});
