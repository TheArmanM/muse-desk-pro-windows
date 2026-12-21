import type { ViewBounds, ViewState, ViewStatus } from '@shared/schemas';
import {
  decideNavigation,
  decideWindowOpen,
  isPopupNavigationAllowed,
  isRedirectAllowed,
} from '@main/security/navigation-policy';
import type { Logger } from '@main/logging/logger';
import { buildProbeScript, parseProbeResult } from '@main/services/usage/probe-script';
import type { ProbeResult } from '@main/services/usage/probe-config';

export type ViewEventListener = (event: unknown, ...args: unknown[]) => void;

export interface WindowOpenResult {
  action: 'allow' | 'deny';
  overrideBrowserWindowOptions?: {
    width: number;
    height: number;
    autoHideMenuBar: boolean;
    webPreferences: {
      partition: string;
      contextIsolation: boolean;
      sandbox: boolean;
      nodeIntegration: boolean;
      webSecurity: boolean;
    };
  };
}

/** Bagian Electron WebContents yang dipakai ViewManager. */
export interface ManagedWebContents {
  loadURL(url: string): Promise<void>;
  reload(): void;
  close(): void;
  isDestroyed(): boolean;
  getURL(): string;
  setZoomFactor(factor: number): void;
  capturePage(): Promise<{ toDataURL(): string }>;
  executeJavaScriptInIsolatedWorld(worldId: number, scripts: { code: string }[]): Promise<unknown>;
  navigationHistory: {
    canGoBack(): boolean;
    canGoForward(): boolean;
    goBack(): void;
    goForward(): void;
  };
  setWindowOpenHandler(handler: (details: { url: string }) => WindowOpenResult): void;
  on(event: string, listener: ViewEventListener): void;
}

export interface ManagedView {
  webContents: ManagedWebContents;
  setBounds(bounds: ViewBounds): void;
  setVisible(visible: boolean): void;
}

export interface ViewHost {
  addChildView(view: ManagedView): void;
  removeChildView(view: ManagedView): void;
}

export interface ViewManagerDependencies {
  host: ViewHost;
  createView: (accountId: string) => ManagedView;
  homeUrl: string;
  logger: Logger;
  getHibernateAfterMinutes: () => number | null;
  getZoomFactor: (accountId: string) => number;
  persistZoomFactor: (accountId: string, factor: number) => void;
  markSelected: (accountId: string) => void;
  emitState: (state: ViewState) => void;
  emitShortcutSwitchAccount: (index: number) => void;
  openExternal: (url: string) => void;
  /** Nama partisi sesi akun, untuk popup konektor dengan sesi yang sama. */
  getPartition?: (accountId: string) => string;
  /** Hasil probe status/pemakaian; hanya angka dan status. */
  onProbeResult?: (accountId: string, result: ProbeResult, status: ViewStatus) => void;
  /** Akun selesai bekerja (working -> idle). */
  onFinished?: (accountId: string) => void;
  isWindowVisible?: () => boolean;
  /** Ukuran area konten jendela; bounds view tidak boleh melewatinya. */
  getContentSize?: () => { width: number; height: number } | null;
}

interface ViewEntry {
  accountId: string;
  view: ManagedView | null;
  status: ViewStatus;
  hasLoaded: boolean;
  lastUrl: string | null;
  zoomFactor: number;
  crashRetries: number;
  certificateWarning: boolean;
  blockedHost: string | null;
  hibernateTimer: ReturnType<typeof setTimeout> | null;
  crashTimer: ReturnType<typeof setTimeout> | null;
  probeGeneration: number;
}

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const MAX_CRASH_RETRIES = 3;
const OFFLINE_ERROR_CODES: ReadonlySet<number> = new Set([
  -21, // ERR_NETWORK_CHANGED
  -102, // ERR_CONNECTION_REFUSED
  -105, // ERR_NAME_NOT_RESOLVED
  -106, // ERR_INTERNET_DISCONNECTED
  -109, // ERR_ADDRESS_UNREACHABLE
  -118, // ERR_CONNECTION_TIMED_OUT
]);
const ERR_ABORTED = -3;

/**
 * Mengelola satu WebContentsView per akun: dibuat malas saat pertama
 * dipilih, dihibernasi saat idle, dan dipulihkan saat dipilih lagi.
 *
 * Bounds view hanya berasal dari renderer (slot konten yang diukur dengan
 * ResizeObserver). Main tidak menghitung lebar atau tinggi apa pun.
 */
export class ViewManager {
  private readonly entries = new Map<string, ViewEntry>();
  private activeAccountId: string | null = null;
  private bounds: ViewBounds = { x: 0, y: 0, width: 0, height: 0 };
  private overlayOpen = false;

  constructor(private readonly deps: ViewManagerDependencies) {}

  get activeId(): string | null {
    return this.activeAccountId;
  }

  getState(accountId: string): ViewState {
    const entry = this.entries.get(accountId);
    if (!entry) {
      return {
        accountId,
        status: 'not-created',
        isActive: false,
        canGoBack: false,
        canGoForward: false,
        zoomFactor: this.deps.getZoomFactor(accountId),
        host: null,
        certificateWarning: false,
        blockedHost: null,
      };
    }
    return this.toState(entry);
  }

  select(accountId: string | null): ViewState | null {
    const previousId = this.activeAccountId;
    this.activeAccountId = accountId;

    if (previousId && previousId !== accountId) {
      const previous = this.entries.get(previousId);
      if (previous) {
        previous.view?.setVisible(false);
        this.scheduleHibernate(previous);
        this.emit(previous);
      }
    }

    if (!accountId) {
      return null;
    }

    const entry = this.ensureEntry(accountId);
    this.clearHibernateTimer(entry);
    entry.crashRetries = 0;
    this.deps.markSelected(accountId);

    if (!entry.view) {
      entry.view = this.createAndWireView(entry);
      entry.status = 'loading';
      entry.hasLoaded = false;
      const targetUrl = entry.lastUrl ?? this.deps.homeUrl;
      void entry.view.webContents.loadURL(targetUrl).catch((error: unknown) => {
        this.deps.logger.warn('View gagal memuat URL awal', {
          accountId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    entry.view.setBounds(this.bounds);
    entry.view.setVisible(!this.overlayOpen);
    entry.view.webContents.setZoomFactor(entry.zoomFactor);
    this.startProbe(entry);
    this.emit(entry);
    return this.toState(entry);
  }

  /** Bounds dari renderer; satu-satunya sumber kebenaran posisi view. */
  setBounds(bounds: ViewBounds): void {
    const content = this.deps.getContentSize?.() ?? null;
    const clamped: ViewBounds = content
      ? {
          x: Math.min(Math.max(0, bounds.x), Math.max(0, content.width - 1)),
          y: Math.min(Math.max(0, bounds.y), Math.max(0, content.height - 1)),
          width: Math.max(0, Math.min(bounds.width, content.width - bounds.x)),
          height: Math.max(0, Math.min(bounds.height, content.height - bounds.y)),
        }
      : bounds;
    this.bounds = clamped;
    bounds = clamped;
    const active = this.activeEntry();
    if (active?.view && !this.overlayOpen) {
      active.view.setBounds(bounds);
    }
  }

  navigate(action: 'back' | 'forward' | 'reload' | 'home' | 'retry'): ViewState | null {
    const entry = this.activeEntry();
    if (!entry?.view) {
      return entry ? this.toState(entry) : null;
    }
    const { webContents } = entry.view;
    switch (action) {
      case 'back':
        if (webContents.navigationHistory.canGoBack()) {
          webContents.navigationHistory.goBack();
        }
        break;
      case 'forward':
        if (webContents.navigationHistory.canGoForward()) {
          webContents.navigationHistory.goForward();
        }
        break;
      case 'reload':
        webContents.reload();
        break;
      case 'home':
        void webContents.loadURL(this.deps.homeUrl);
        break;
      case 'retry':
        entry.crashRetries = 0;
        entry.certificateWarning = false;
        if (entry.status === 'error' || entry.status === 'offline') {
          void webContents.loadURL(entry.lastUrl ?? this.deps.homeUrl);
        } else {
          webContents.reload();
        }
        break;
    }
    this.emit(entry);
    return this.toState(entry);
  }

  zoom(action: 'in' | 'out' | 'reset'): ViewState | null {
    const entry = this.activeEntry();
    if (!entry) {
      return null;
    }
    entry.zoomFactor =
      action === 'reset' ? 1 : nextZoomStep(entry.zoomFactor, action === 'in' ? 1 : -1);
    entry.view?.webContents.setZoomFactor(entry.zoomFactor);
    this.deps.persistZoomFactor(entry.accountId, entry.zoomFactor);
    this.emit(entry);
    return this.toState(entry);
  }

  /**
   * Menghibernasi akun idle: webContents ditutup, partisi sesi tetap.
   * Akun aktif dan akun yang sedang bekerja tidak pernah dihibernasi.
   */
  hibernate(accountId: string): ViewState {
    const entry = this.ensureEntry(accountId);
    if (
      accountId === this.activeAccountId ||
      entry.status === 'working' ||
      entry.status === 'loading' ||
      !entry.view
    ) {
      return this.toState(entry);
    }
    this.closeView(entry);
    entry.status = 'hibernated';
    this.deps.logger.info('View akun dihibernasi', { accountId });
    this.emit(entry);
    return this.toState(entry);
  }

  /** Menghancurkan view akun (sebelum sesi dibersihkan atau akun dihapus). */
  destroyAccount(accountId: string): void {
    const entry = this.entries.get(accountId);
    if (!entry) {
      return;
    }
    this.clearHibernateTimer(entry);
    if (entry.crashTimer) {
      clearTimeout(entry.crashTimer);
      entry.crashTimer = null;
    }
    this.closeView(entry);
    this.entries.delete(accountId);
    if (this.activeAccountId === accountId) {
      this.activeAccountId = null;
    }
  }

  /**
   * Overlay di atas view native: ambil snapshot capturePage, sembunyikan
   * view selama overlay terbuka, tampilkan lagi saat ditutup.
   */
  async setOverlay(open: boolean): Promise<{ snapshotDataUrl: string | null }> {
    this.overlayOpen = open;
    const entry = this.activeEntry();
    if (!entry?.view) {
      return { snapshotDataUrl: null };
    }
    if (open) {
      let snapshotDataUrl: string | null = null;
      try {
        const image = await entry.view.webContents.capturePage();
        snapshotDataUrl = image.toDataURL();
      } catch (error) {
        this.deps.logger.warn('Snapshot overlay gagal diambil', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      entry.view.setVisible(false);
      return { snapshotDataUrl };
    }
    entry.view.setBounds(this.bounds);
    entry.view.setVisible(true);
    return { snapshotDataUrl: null };
  }

  /** Menandai peringatan sertifikat untuk view pemilik webContents itu. */
  markCertificateWarning(webContents: unknown): boolean {
    for (const entry of this.entries.values()) {
      if (entry.view && entry.view.webContents === webContents) {
        entry.certificateWarning = true;
        entry.status = 'error';
        this.emit(entry);
        return true;
      }
    }
    return false;
  }

  /** Memasang ulang probe semua view hidup, misalnya saat jendela tampil lagi. */
  refreshProbes(): void {
    for (const entry of this.entries.values()) {
      if (entry.view) {
        this.startProbe(entry);
      }
    }
  }

  private startProbe(entry: ViewEntry): void {
    if (!entry.view || !this.deps.onProbeResult) {
      return;
    }
    if (this.deps.isWindowVisible && !this.deps.isWindowVisible()) {
      return;
    }
    const generation = ++entry.probeGeneration;
    const { webContents } = entry.view;
    void webContents
      .executeJavaScriptInIsolatedWorld(1001, [{ code: buildProbeScript() }])
      .then((raw) => {
        if (generation !== entry.probeGeneration || !entry.view) {
          return;
        }
        const result = parseProbeResult(raw);
        if (result) {
          this.deps.onProbeResult?.(entry.accountId, result, entry.status);
        }
        // Pasang lagi selama view hidup dan jendela terlihat. Probe
        // berikutnya menunggu mutasi DOM, bukan polling berkala.
        this.startProbe(entry);
      })
      .catch(() => {
        // Halaman berpindah atau view ditutup; probe berhenti diam-diam.
      });
  }

  dispose(): void {
    for (const accountId of [...this.entries.keys()]) {
      this.destroyAccount(accountId);
    }
    this.activeAccountId = null;
  }

  private activeEntry(): ViewEntry | null {
    if (!this.activeAccountId) {
      return null;
    }
    return this.entries.get(this.activeAccountId) ?? null;
  }

  private ensureEntry(accountId: string): ViewEntry {
    let entry = this.entries.get(accountId);
    if (!entry) {
      entry = {
        accountId,
        view: null,
        status: 'not-created',
        hasLoaded: false,
        lastUrl: null,
        zoomFactor: this.deps.getZoomFactor(accountId),
        crashRetries: 0,
        certificateWarning: false,
        blockedHost: null,
        hibernateTimer: null,
        crashTimer: null,
        probeGeneration: 0,
      };
      this.entries.set(accountId, entry);
    }
    return entry;
  }

  private createAndWireView(entry: ViewEntry): ManagedView {
    const view = this.deps.createView(entry.accountId);
    const { webContents } = view;
    this.deps.host.addChildView(view);

    webContents.setWindowOpenHandler(({ url }) => {
      const decision = decideWindowOpen(url);
      if (decision.action === 'allow-popup') {
        // Popup konektor/OAuth: jendela anak dengan sesi akun yang sama,
        // tanpa preload/Node, agar alur opener halaman Muse berfungsi.
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 560,
            height: 720,
            autoHideMenuBar: true,
            webPreferences: {
              partition:
                this.deps.getPartition?.(entry.accountId) ?? `persist:acc-${entry.accountId}`,
              contextIsolation: true,
              sandbox: true,
              nodeIntegration: false,
              webSecurity: true,
            },
          },
        };
      }
      if (decision.action === 'open-external') {
        this.deps.openExternal(decision.url);
      }
      return { action: 'deny' };
    });

    webContents.on('did-create-window', (_event, childWindow) => {
      const child = childWindow as {
        webContents?: {
          setWindowOpenHandler: (handler: (details: { url: string }) => WindowOpenResult) => void;
          on: (event: string, listener: ViewEventListener) => void;
        };
      };
      const childContents = child.webContents;
      if (!childContents) {
        return;
      }
      // Popup tidak boleh membuka popup lagi atau keluar dari https.
      childContents.setWindowOpenHandler(({ url }) => {
        const decision = decideWindowOpen(url);
        if (decision.action === 'open-external' || decision.action === 'allow-popup') {
          this.deps.openExternal(url);
        }
        return { action: 'deny' };
      });
      const guardPopupNavigation: ViewEventListener = (event, url) => {
        if (typeof url !== 'string' || !isPopupNavigationAllowed(url)) {
          (event as { preventDefault: () => void }).preventDefault();
        }
      };
      childContents.on('will-navigate', guardPopupNavigation);
      childContents.on('will-redirect', guardPopupNavigation);
    });

    webContents.on('will-navigate', (event, url) => {
      if (typeof url !== 'string') {
        return;
      }
      const decision = decideNavigation(url, this.deps.homeUrl);
      if (decision.action === 'deny-silent') {
        // Pelacak dikenal (mis. DoubleClick): blokir tanpa banner dan
        // tanpa membuka browser sistem; ini bukan bagian login.
        (event as { preventDefault: () => void }).preventDefault();
        this.deps.logger.info('Navigasi pelacak diblokir diam-diam', {
          accountId: entry.accountId,
          host: hostOf(url),
        });
        return;
      }
      if (decision.action !== 'allow') {
        (event as { preventDefault: () => void }).preventDefault();
        entry.blockedHost = hostOf(url);
        this.deps.logger.warn('Navigasi di luar allowlist ditolak', {
          accountId: entry.accountId,
          host: entry.blockedHost,
        });
        this.emit(entry);
        if (decision.action === 'open-external') {
          this.deps.openExternal(decision.url);
        }
      }
    });

    webContents.on('will-redirect', (event, url) => {
      if (
        typeof url === 'string' &&
        decideNavigation(url, this.deps.homeUrl).action === 'deny-silent'
      ) {
        (event as { preventDefault: () => void }).preventDefault();
        this.deps.logger.info('Redirect pelacak diblokir diam-diam', {
          accountId: entry.accountId,
          host: hostOf(url),
        });
        return;
      }
      if (typeof url !== 'string' || !isRedirectAllowed(url, this.deps.homeUrl)) {
        (event as { preventDefault: () => void }).preventDefault();
        entry.blockedHost = typeof url === 'string' ? hostOf(url) : null;
        this.deps.logger.warn('Redirect di luar allowlist ditolak', {
          accountId: entry.accountId,
          host: entry.blockedHost,
        });
        this.emit(entry);
      }
    });

    webContents.on('did-start-loading', () => {
      entry.status = entry.hasLoaded ? 'working' : 'loading';
      this.emit(entry);
    });

    webContents.on('did-stop-loading', () => {
      entry.hasLoaded = true;
      if (hostOf(webContents.getURL()) !== null) {
        entry.blockedHost = null;
      }
      const wasWorking = entry.status === 'working';
      if (entry.status === 'loading' || entry.status === 'working') {
        entry.status = 'idle';
      }
      if (wasWorking) {
        this.deps.onFinished?.(entry.accountId);
      }
      this.startProbe(entry);
      entry.lastUrl = safeUrl(webContents.getURL()) ?? entry.lastUrl;
      this.touch(entry);
      this.emit(entry);
    });

    webContents.on('did-navigate', (_event, url) => {
      if (typeof url === 'string') {
        entry.lastUrl = url;
      }
      this.touch(entry);
      this.emit(entry);
    });

    webContents.on('did-navigate-in-page', (_event, url) => {
      if (typeof url === 'string') {
        entry.lastUrl = url;
      }
      this.touch(entry);
    });

    webContents.on('page-title-updated', () => {
      // Judul halaman tidak dibaca; event ini hanya penanda aktivitas.
      this.touch(entry);
    });

    webContents.on('did-fail-load', (_event, errorCode, _description, _url, isMainFrame) => {
      if (isMainFrame !== true || errorCode === ERR_ABORTED) {
        return;
      }
      entry.status =
        typeof errorCode === 'number' && OFFLINE_ERROR_CODES.has(errorCode) ? 'offline' : 'error';
      this.deps.logger.warn('View gagal memuat halaman', {
        accountId: entry.accountId,
        errorCode: typeof errorCode === 'number' ? errorCode : null,
      });
      this.emit(entry);
    });

    webContents.on('render-process-gone', (_event, details) => {
      const reason =
        typeof details === 'object' && details !== null && 'reason' in details
          ? String((details as { reason: unknown }).reason)
          : 'unknown';
      this.deps.logger.error('Render process view berhenti', {
        accountId: entry.accountId,
        reason,
        retries: entry.crashRetries,
      });
      if (entry.crashRetries >= MAX_CRASH_RETRIES) {
        entry.status = 'error';
        this.emit(entry);
        return;
      }
      entry.crashRetries += 1;
      entry.status = 'loading';
      const backoffMs = 1000 * 2 ** (entry.crashRetries - 1);
      entry.crashTimer = setTimeout(() => {
        entry.crashTimer = null;
        if (entry.view && !entry.view.webContents.isDestroyed()) {
          entry.view.webContents.reload();
        }
      }, backoffMs);
      this.emit(entry);
    });

    webContents.on('before-input-event', (event, input) => {
      this.handleShortcut(entry, event, input);
    });

    return view;
  }

  private handleShortcut(entry: ViewEntry, event: unknown, input: unknown): void {
    if (typeof input !== 'object' || input === null) {
      return;
    }
    const key = input as {
      type?: string;
      key?: string;
      control?: boolean;
      meta?: boolean;
      alt?: boolean;
    };
    if (key.type !== 'keyDown' || !key.control || key.alt || typeof key.key !== 'string') {
      return;
    }
    const preventDefault = (): void => (event as { preventDefault: () => void }).preventDefault();

    if (/^[1-9]$/.test(key.key)) {
      preventDefault();
      this.deps.emitShortcutSwitchAccount(Number(key.key) - 1);
      return;
    }
    if (entry.accountId !== this.activeAccountId) {
      return;
    }
    if (key.key === '=' || key.key === '+') {
      preventDefault();
      this.zoom('in');
    } else if (key.key === '-') {
      preventDefault();
      this.zoom('out');
    } else if (key.key === '0') {
      preventDefault();
      this.zoom('reset');
    }
  }

  private touch(entry: ViewEntry): void {
    if (entry.accountId !== this.activeAccountId) {
      this.scheduleHibernate(entry);
    }
  }

  private scheduleHibernate(entry: ViewEntry): void {
    this.clearHibernateTimer(entry);
    const minutes = this.deps.getHibernateAfterMinutes();
    if (minutes === null || !entry.view) {
      return;
    }
    entry.hibernateTimer = setTimeout(() => {
      entry.hibernateTimer = null;
      if (entry.status === 'working' || entry.status === 'loading') {
        this.scheduleHibernate(entry);
        return;
      }
      this.hibernate(entry.accountId);
    }, minutes * 60_000);
  }

  private clearHibernateTimer(entry: ViewEntry): void {
    if (entry.hibernateTimer) {
      clearTimeout(entry.hibernateTimer);
      entry.hibernateTimer = null;
    }
  }

  private closeView(entry: ViewEntry): void {
    entry.probeGeneration += 1;
    if (!entry.view) {
      return;
    }
    const { view } = entry;
    entry.view = null;
    this.deps.host.removeChildView(view);
    if (!view.webContents.isDestroyed()) {
      view.webContents.close();
    }
  }

  private toState(entry: ViewEntry): ViewState {
    const webContents = entry.view?.webContents;
    return {
      accountId: entry.accountId,
      status: entry.status,
      isActive: entry.accountId === this.activeAccountId,
      canGoBack: webContents?.navigationHistory.canGoBack() ?? false,
      canGoForward: webContents?.navigationHistory.canGoForward() ?? false,
      zoomFactor: entry.zoomFactor,
      host: hostOf(webContents?.getURL() ?? entry.lastUrl),
      certificateWarning: entry.certificateWarning,
      blockedHost: entry.blockedHost,
    };
  }

  private emit(entry: ViewEntry): void {
    this.deps.emitState(this.toState(entry));
  }
}

function nextZoomStep(current: number, direction: 1 | -1): number {
  if (direction === 1) {
    return ZOOM_STEPS.find((step) => step > current + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]!;
  }
  return [...ZOOM_STEPS].reverse().find((step) => step < current - 0.001) ?? ZOOM_STEPS[0]!;
}

function safeUrl(url: string): string | null {
  return url && url !== 'about:blank' ? url : null;
}

function hostOf(url: string | null): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
