import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Notification,
  protocol,
  Menu,
  nativeImage,
  session,
  shell,
  Tray,
  WebContentsView,
} from 'electron';
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;
import { APP_SCHEME } from '@shared/constants';
import { ipcEvents } from '@shared/ipc-contract';
import { resolveHomeUrl } from './config';
import { backupDatabaseIfDue, openDatabase } from './db/database';
import { createIpcHandlers } from './ipc/handlers';
import { registerIpcHandlers } from './ipc/register';
import { createElectronLogger } from './logging/electron-logger';
import { mimeTypeForPath, RENDERER_CSP, resolveAppProtocolPath } from './security/app-protocol';
import { AccountsService } from './services/accounts-service';
import { SettingsService } from './services/settings-service';
import { SessionService, type PartitionSession } from './services/session-service';
import { WindowStateService } from './services/window-state-service';
import { DownloadsService } from './services/downloads-service';
import { ViewManager, type ManagedView } from './services/views/view-manager';
import { partitionNameForAccount } from './services/session-service';
import { createMainWindow } from './windows/main-window';
import { UsageService } from './services/usage/usage-service';
import { NetworkService } from './services/network/network-service';
import { UpdaterService, type AutoUpdaterLike } from './services/updater/updater-service';
import { DataTransferService } from './services/data-transfer';
import { TrayService } from './services/tray/tray-service';
import type { MetadataTransferResult } from '@shared/schemas';

const logger = createElectronLogger();

// Skema renderer harus didaftarkan sebelum app ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

process.on('uncaughtException', (error) => {
  logger.error('uncaughtException', { error: error.message, stack: error.stack });
});
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', {
    reason: reason instanceof Error ? reason.message : String(reason),
  });
});

let mainWindow: BrowserWindow | null = null;

function focusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

async function start(): Promise<void> {
  const homeUrl = resolveHomeUrl(process.env);
  const userDataDir = app.getPath('userData');
  const devRendererUrl = process.env['ELECTRON_RENDERER_URL'] ?? null;

  const { db, recoveredCorruptPath } = openDatabase(userDataDir, logger);
  if (recoveredCorruptPath) {
    logger.warn('Database dipulihkan dari file korup yang dipindahkan', {
      recoveredCorruptPath,
    });
  }
  void backupDatabaseIfDue(db, userDataDir, logger).catch((error: unknown) => {
    logger.error('Cadangan database harian gagal', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  const accounts = new AccountsService(db);
  const settings = new SettingsService(db, logger);
  const windowState = new WindowStateService(userDataDir, logger);

  const sendToRenderer = (channel: string, payload: unknown): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload);
    }
  };

  const downloads = new DownloadsService(app.getPath('downloads'), logger, (info) => {
    sendToRenderer(ipcEvents.downloadCompleted.channel, {
      filename: info.filename,
      success: info.success,
    });
    if (Notification.isSupported()) {
      const notification = new Notification({
        title: info.success ? 'Unduhan selesai' : 'Unduhan gagal',
        body: info.filename,
      });
      notification.on('click', () => {
        shell.showItemInFolder(info.savePath);
      });
      notification.show();
    }
  });

  const usage = new UsageService(db, logger, (monitor) =>
    sendToRenderer(ipcEvents.monitorChanged.channel, { monitor }),
  );
  const network = new NetworkService({
    logger,
    homeUrl,
    isWindowVisible: () =>
      mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.isVisible(),
    publicIpLookupEnabled: () => settings.get().publicIpLookupEnabled,
  });
  const updater = new UpdaterService({
    updater: autoUpdater as unknown as AutoUpdaterLike,
    currentVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    getChannel: () => settings.get().updateChannel,
    logger,
    emitState: (update) => sendToRenderer(ipcEvents.updateChanged.channel, { update }),
  });

  const dataTransfer = new DataTransferService({
    logger,
    showSaveDialog: async (defaultFilename) => {
      const options = { defaultPath: join(app.getPath('documents'), defaultFilename) };
      const result =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showSaveDialog(mainWindow, options)
          : await dialog.showSaveDialog(options);
      return result.canceled ? null : (result.filePath ?? null);
    },
    showOpenDialog: async () => {
      const options: Electron.OpenDialogOptions = {
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      };
      const result =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    writeTextFile: async (path, content) => {
      await writeFile(path, content, 'utf8');
    },
    readTextFile: async (path) => readFile(path, 'utf8'),
  });

  const emitAccountsChanged = (): void =>
    sendToRenderer(ipcEvents.accountsChanged.channel, { accounts: accounts.list() });
  const emitSettingsChanged = (): void =>
    sendToRenderer(ipcEvents.settingsChanged.channel, { settings: settings.get() });

  const importAccounts = (
    imported: readonly {
      name: string;
      role: string;
      icon: Parameters<AccountsService['create']>[0]['icon'];
      color: string;
      groupName: string | null;
    }[],
  ): number => {
    let created = 0;
    for (const item of imported) {
      accounts.create(item);
      created += 1;
    }
    if (created > 0) {
      emitAccountsChanged();
    }
    return created;
  };

  const cancelled: MetadataTransferResult = {
    cancelled: true,
    accountsAffected: 0,
    message: null,
  };

  const sessions = new SessionService(
    (partition) => session.fromPartition(partition) as unknown as PartitionSession,
    logger,
    new URL(homeUrl).origin,
    {
      confirmMedia: async (accountId) => {
        const account = accounts.getById(accountId);
        const options = {
          type: 'question' as const,
          buttons: ['Izinkan', 'Tolak'],
          defaultId: 1,
          cancelId: 1,
          title: 'Izin kamera dan mikrofon',
          message: `Izinkan kamera dan mikrofon untuk akun "${account?.name ?? accountId}"?`,
          detail: 'Keputusan ini diingat untuk akun ini selama aplikasi berjalan.',
        };
        const result =
          mainWindow && !mainWindow.isDestroyed()
            ? await dialog.showMessageBox(mainWindow, options)
            : await dialog.showMessageBox(options);
        return result.response === 0;
      },
      onPartitionReady: (partitionSession) => {
        downloads.attach(partitionSession);
      },
    },
  );

  const rendererRoot = join(import.meta.dirname, '../renderer');
  protocol.handle(APP_SCHEME, async (request) => {
    const filePath = resolveAppProtocolPath(rendererRoot, request.url);
    if (!filePath) {
      return new Response('Not found', { status: 404 });
    }
    try {
      const body = await readFile(filePath);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': mimeTypeForPath(filePath),
          'Content-Security-Policy': RENDERER_CSP,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  let viewsRef: ViewManager | null = null;
  const openWindow = (): void => {
    mainWindow = createMainWindow({
      state: windowState.load(),
      devRendererUrl,
      logger,
      onStateChanged: (state) => windowState.scheduleSave(state),
      onClosed: () => {
        windowState.flush();
        mainWindow = null;
      },
      shouldMinimizeToTray: () => settings.get().minimizeToTray,
      onVisibilityChanged: (visible) => {
        if (visible) {
          viewsRef?.refreshProbes();
          void network
            .getStatus()
            .then((status) =>
              sendToRenderer(ipcEvents.networkChanged.channel, { network: status }),
            );
        }
      },
    });
  };

  openWindow();

  const views = new ViewManager({
    host: {
      addChildView: (view) => {
        mainWindow?.contentView.addChildView(view as unknown as WebContentsView);
      },
      removeChildView: (view) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.contentView.removeChildView(view as unknown as WebContentsView);
        }
      },
    },
    createView: (accountId) => {
      // Pastikan handler izin dan unduhan terpasang pada partisi akun.
      sessions.getSession(accountId);
      return new WebContentsView({
        webPreferences: {
          partition: partitionNameForAccount(accountId),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      }) as unknown as ManagedView;
    },
    homeUrl,
    getPartition: (accountId) => partitionNameForAccount(accountId),
    getContentSize: () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return null;
      }
      const [width = 0, height = 0] = mainWindow.getContentSize();
      return { width, height };
    },
    logger,
    getHibernateAfterMinutes: () => settings.get().hibernateAfterMinutes,
    getZoomFactor: (accountId) => accounts.getById(accountId)?.zoomFactor ?? 1,
    persistZoomFactor: (accountId, factor) => accounts.setZoomFactor(accountId, factor),
    markSelected: (accountId) => accounts.markSelected(accountId),
    emitState: (viewState) => sendToRenderer(ipcEvents.viewStateChanged.channel, { viewState }),
    emitShortcutSwitchAccount: (index) =>
      sendToRenderer(ipcEvents.shortcutSwitchAccount.channel, { index }),
    openExternal: (url) => {
      void shell.openExternal(url);
    },
    onProbeResult: (accountId, result, status) => usage.recordProbe(accountId, result, status),
    onFinished: (accountId) => {
      if (!settings.get().notifyOnFinish || !Notification.isSupported()) {
        return;
      }
      const account = accounts.getById(accountId);
      const notification = new Notification({
        title: 'Akun selesai',
        body: account ? `${account.name} selesai bekerja.` : 'Satu akun selesai bekerja.',
      });
      notification.on('click', focusMainWindow);
      notification.show();
    },
    isWindowVisible: () =>
      mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.isVisible(),
  });
  viewsRef = views;

  const tray = new TrayService({
    createTray: () => {
      const iconPath = app.isPackaged
        ? join(process.resourcesPath, 'icon.png')
        : join(import.meta.dirname, '../../build/icon.png');
      const image = nativeImage.createFromPath(iconPath);
      return new Tray(
        image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16 }),
      );
    },
    buildMenu: (items) => Menu.buildFromTemplate(items as Electron.MenuItemConstructorOptions[]),
    listAccounts: () => accounts.list(),
    onSelectAccount: (accountId) => {
      sendToRenderer(ipcEvents.shortcutSwitchAccount.channel, {
        index: accounts.list().findIndex((account) => account.id === accountId),
      });
    },
    onShowWindow: focusMainWindow,
    onQuit: () => app.quit(),
    logger,
  });
  tray.start();

  app.on('certificate-error', (event, webContents, _url, _error, _certificate, callback) => {
    // Sertifikat tidak valid selalu ditolak dan ditandai di state view.
    event.preventDefault();
    views.markCertificateWarning(webContents);
    callback(false);
  });

  registerIpcHandlers(
    ipcMain,
    createIpcHandlers({
      accounts,
      settings,
      sessions,
      logger,
      appVersion: app.getVersion(),
      databaseRecovered: recoveredCorruptPath !== null,
      emitAccountsChanged: () => {
        emitAccountsChanged();
        tray.refreshMenu();
      },
      emitSettingsChanged,
      views,
      usage,
      network,
      updater,
      exportMetadata: async () => {
        const path = await dataTransfer.exportMetadata(accounts.list(), settings.get());
        return path
          ? { cancelled: false, accountsAffected: accounts.list().length, message: null }
          : cancelled;
      },
      importMetadata: async () => {
        const imported = await dataTransfer.importMetadata();
        if (!imported) {
          return cancelled;
        }
        if (Object.keys(imported.settingsPatch).length > 0) {
          settings.update({ patch: imported.settingsPatch });
          emitSettingsChanged();
        }
        const created = importAccounts(imported.accounts);
        tray.refreshMenu();
        return { cancelled: false, accountsAffected: created, message: null };
      },
      importLegacyAccounts: async () => {
        const imported = await dataTransfer.importLegacyAccounts();
        if (!imported) {
          return cancelled;
        }
        const created = importAccounts(imported);
        tray.refreshMenu();
        return { cancelled: false, accountsAffected: created, message: null };
      },
      openLogsFolder: async () => {
        const error = await shell.openPath(app.getPath('logs'));
        return { opened: error === '' };
      },
      exportDiagnostics: async () => {
        const path = await dataTransfer.exportDiagnostics({
          appVersion: app.getVersion(),
          platform: process.platform,
          accountCount: accounts.list().length,
          settings: settings.get(),
          updateState: updater.getState(),
        });
        return path ? { cancelled: false, accountsAffected: 0, message: null } : cancelled;
      },
      onSettingsUpdated: () => {
        updater.applyChannel();
        app.setLoginItemSettings({ openAtLogin: settings.get().startWithWindows });
      },
    }),
    logger,
    devRendererUrl,
  );

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      openWindow();
    } else {
      focusMainWindow();
    }
  });

  // Cek update di latar belakang hanya pada build terpasang; unduhan
  // tetap menunggu persetujuan pengguna di Pengaturan.
  if (app.isPackaged) {
    setTimeout(() => void updater.check(), 15_000);
  }
  app.setLoginItemSettings({ openAtLogin: settings.get().startWithWindows });

  const networkTimer = setInterval(() => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      void network
        .getStatus()
        .then((status) => sendToRenderer(ipcEvents.networkChanged.channel, { network: status }));
    }
  }, 60_000);

  app.on('before-quit', () => {
    clearInterval(networkTimer);
    tray.destroy();
    views.dispose();
    windowState.flush();
    try {
      db.close();
    } catch (error) {
      logger.error('Gagal menutup database', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  logger.info('Muse Deck Pro dimulai', {
    version: app.getVersion(),
    homeOrigin: new URL(homeUrl).origin,
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', focusMainWindow);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  // Menu bawaan Electron membawa akselerator zoom (Ctrl+plus/minus/0)
  // yang men-zoom shell dan mengacaukan bounds view native. Aplikasi ini
  // tidak memakai menu aplikasi; pintasannya ditangani renderer dan view.
  Menu.setApplicationMenu(null);

  void app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      // Error non-korup (migrasi gagal, izin, disk, skema terlalu baru)
      // sampai di sini tanpa file database disentuh. Tampilkan pesan yang
      // jelas lalu keluar; jangan membuat database pengganti.
      const message = error instanceof Error ? error.message : String(error);
      logger.error('Aplikasi gagal dimulai', { error: message });
      dialog.showErrorBox(
        'Muse Deck Pro tidak dapat dimulai',
        `${message}\n\nData Anda tidak diubah. Periksa folder log untuk detail.`,
      );
      app.quit();
    });
}
