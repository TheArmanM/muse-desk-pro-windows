import type { Account } from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

export interface TrayMenuItem {
  label?: string;
  type?: 'separator';
  click?: () => void;
}

export interface TrayLike {
  setToolTip(tooltip: string): void;
  setContextMenu(menu: unknown): void;
  on(event: 'click' | 'double-click', listener: () => void): void;
  destroy(): void;
}

export interface TrayDependencies {
  createTray: () => TrayLike;
  buildMenu: (items: TrayMenuItem[]) => unknown;
  listAccounts: () => Account[];
  onSelectAccount: (accountId: string) => void;
  onShowWindow: () => void;
  onQuit: () => void;
  logger: Logger;
}

/** Menu tray cepat: buka jendela, pindah akun, keluar. */
export class TrayService {
  private tray: TrayLike | null = null;

  constructor(private readonly deps: TrayDependencies) {}

  start(): void {
    if (this.tray) {
      return;
    }
    try {
      this.tray = this.deps.createTray();
      this.tray.setToolTip('Muse Deck Pro');
      this.tray.on('click', () => this.deps.onShowWindow());
      this.tray.on('double-click', () => this.deps.onShowWindow());
      this.refreshMenu();
    } catch (error) {
      this.deps.logger.warn('Tray gagal dibuat', {
        error: error instanceof Error ? error.message : String(error),
      });
      this.tray = null;
    }
  }

  refreshMenu(): void {
    if (!this.tray) {
      return;
    }
    const accounts = this.deps.listAccounts();
    const items: TrayMenuItem[] = [
      { label: 'Buka Muse Deck Pro', click: () => this.deps.onShowWindow() },
      { type: 'separator' },
      ...accounts.map((account) => ({
        label: account.name,
        click: () => {
          this.deps.onShowWindow();
          this.deps.onSelectAccount(account.id);
        },
      })),
      ...(accounts.length > 0 ? [{ type: 'separator' as const }] : []),
      { label: 'Keluar', click: () => this.deps.onQuit() },
    ];
    this.tray.setContextMenu(this.deps.buildMenu(items));
  }

  destroy(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}
