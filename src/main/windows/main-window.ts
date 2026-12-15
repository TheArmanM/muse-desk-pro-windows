import { join } from 'node:path';
import { BrowserWindow, shell } from 'electron';
import { APP_ENTRY_URL } from '@shared/constants';
import type { WindowState } from '@main/services/window-state-service';
import type { Logger } from '@main/logging/logger';
import { isTrustedSenderUrl } from '@main/security/ipc-guard';

export interface MainWindowOptions {
  state: WindowState;
  devRendererUrl: string | null;
  logger: Logger;
  onStateChanged: (state: WindowState) => void;
  onClosed: () => void;
  shouldMinimizeToTray?: () => boolean;
  onVisibilityChanged?: (visible: boolean) => void;
}

/**
 * Jendela utama dengan frame bawaan sistem (bukan tombol jendela palsu)
 * dan preferensi keamanan ketat untuk renderer aplikasi.
 */
export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const { state } = options;
  const window = new BrowserWindow({
    width: state.width,
    height: state.height,
    ...(state.x !== null && state.y !== null ? { x: state.x, y: state.y } : {}),
    minWidth: 760,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    title: 'Muse Deck Pro',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  // Zoom shell dikunci di 100%: bounds view native diukur renderer dalam
  // piksel CSS, jadi zoom shell akan menggeser posisi view. Zoom yang
  // boleh berubah hanya zoom per akun di dalam view Muse.
  window.webContents.setZoomFactor(1);
  window.webContents.setVisualZoomLevelLimits(1, 1);
  window.webContents.on('zoom-changed', (event) => {
    event.preventDefault();
    window.webContents.setZoomFactor(1);
  });

  if (state.isMaximized) {
    window.maximize();
  }

  window.once('ready-to-show', () => {
    window.show();
  });

  const captureState = (): WindowState => {
    const bounds = window.getNormalBounds();
    return {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: window.isMaximized(),
    };
  };
  const notifyState = (): void => options.onStateChanged(captureState());
  window.on('resize', notifyState);
  window.on('move', notifyState);
  window.on('maximize', notifyState);
  window.on('unmaximize', notifyState);
  window.on('minimize', () => {
    if (options.shouldMinimizeToTray?.()) {
      window.hide();
    }
  });
  window.on('show', () => options.onVisibilityChanged?.(true));
  window.on('hide', () => options.onVisibilityChanged?.(false));
  window.on('close', notifyState);
  window.on('closed', options.onClosed);

  // Renderer aplikasi tidak boleh menavigasi ke mana pun atau membuka jendela.
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedSenderUrl(url, options.devRendererUrl)) {
      event.preventDefault();
      options.logger.warn('Navigasi renderer ditolak', { url });
    }
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (options.devRendererUrl) {
    void window.loadURL(options.devRendererUrl);
  } else {
    void window.loadURL(APP_ENTRY_URL);
  }

  return window;
}
