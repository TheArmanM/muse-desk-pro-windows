import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import {
  ViewManager,
  type ManagedView,
  type ViewEventListener,
} from '@main/services/views/view-manager';

const ACCOUNT_A = '00000000-0000-4000-8000-000000000001';
const ACCOUNT_B = '00000000-0000-4000-8000-000000000002';

interface FakeView extends ManagedView {
  listeners: Map<string, ViewEventListener>;
  emit: (event: string, ...args: unknown[]) => void;
  windowOpenHandler:
    | ((details: { url: string }) => { action: string; overrideBrowserWindowOptions?: unknown })
    | null;
  visible: boolean;
  bounds: unknown;
  closed: boolean;
  url: string;
}

function createFakeView(): FakeView {
  const listeners = new Map<string, ViewEventListener>();
  const view: FakeView = {
    listeners,
    windowOpenHandler: null,
    visible: false,
    bounds: null,
    closed: false,
    url: 'about:blank',
    emit: (event, ...args) => listeners.get(event)?.({}, ...args),
    setBounds: vi.fn((bounds) => {
      view.bounds = bounds;
    }),
    setVisible: vi.fn((visible) => {
      view.visible = visible;
    }),
    webContents: {
      loadURL: vi.fn(async (url: string) => {
        view.url = url;
      }),
      reload: vi.fn(),
      close: vi.fn(() => {
        view.closed = true;
      }),
      isDestroyed: () => view.closed,
      getURL: () => view.url,
      setZoomFactor: vi.fn(),
      capturePage: vi.fn(async () => ({ toDataURL: () => 'data:image/png;base64,x' })),
      executeJavaScriptInIsolatedWorld: vi.fn(async () => ({
        loginState: 'logged-in',
        usagePercent: 42,
      })),
      navigationHistory: {
        canGoBack: () => true,
        canGoForward: () => false,
        goBack: vi.fn(),
        goForward: vi.fn(),
      },
      setWindowOpenHandler: (handler) => {
        view.windowOpenHandler = handler;
      },
      on: (event, listener) => {
        listeners.set(event, listener);
      },
    },
  };
  return view;
}

function setup(
  hibernateMinutes: number | null = 15,
  contentSize: { width: number; height: number } | null = null,
) {
  const created: FakeView[] = [];
  const host = { addChildView: vi.fn(), removeChildView: vi.fn() };
  const emitState = vi.fn();
  const emitShortcut = vi.fn();
  const openExternal = vi.fn();
  const persistZoom = vi.fn();
  const manager = new ViewManager({
    host,
    createView: () => {
      const view = createFakeView();
      created.push(view);
      return view;
    },
    homeUrl: 'https://muse.ai',
    logger: noopLogger,
    getHibernateAfterMinutes: () => hibernateMinutes,
    getZoomFactor: () => 1,
    persistZoomFactor: persistZoom,
    markSelected: vi.fn(),
    emitState,
    emitShortcutSwitchAccount: emitShortcut,
    openExternal,
    getContentSize: () => contentSize,
  });
  return { manager, created, host, emitState, emitShortcut, openExternal, persistZoom };
}

describe('ViewManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('view dibuat malas saat pertama dipilih dan memuat beranda', () => {
    const { manager, created } = setup();
    expect(manager.getState(ACCOUNT_A).status).toBe('not-created');
    expect(created).toHaveLength(0);

    manager.setBounds({ x: 264, y: 49, width: 900, height: 700 });
    const state = manager.select(ACCOUNT_A);

    expect(created).toHaveLength(1);
    expect(created[0]?.webContents.loadURL).toHaveBeenCalledWith('https://muse.ai');
    expect(created[0]?.bounds).toEqual({ x: 264, y: 49, width: 900, height: 700 });
    expect(created[0]?.visible).toBe(true);
    expect(state?.status).toBe('loading');
    expect(state?.isActive).toBe(true);
  });

  it('bounds dari renderer diterapkan apa adanya ke view aktif', () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    manager.setBounds({ x: 10, y: 20, width: 300, height: 400 });
    expect(created[0]?.bounds).toEqual({ x: 10, y: 20, width: 300, height: 400 });
  });

  it('bounds dijepit ke ukuran area konten jendela', () => {
    const { manager, created } = setup(15, { width: 1000, height: 800 });
    manager.select(ACCOUNT_A);
    manager.setBounds({ x: 264, y: 49, width: 900, height: 900 });
    expect(created[0]?.bounds).toEqual({ x: 264, y: 49, width: 736, height: 751 });
    manager.setBounds({ x: -5, y: -5, width: 100, height: 100 });
    expect(created[0]?.bounds).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it('akun idle dihibernasi dan dipulihkan ke URL terakhir saat dipilih', () => {
    const { manager, created } = setup(15);
    manager.select(ACCOUNT_A);
    created[0]?.emit('did-stop-loading');
    created[0]?.emit('did-navigate', 'https://muse.ai/chat/abc');
    manager.select(ACCOUNT_B);
    expect(created).toHaveLength(2);
    expect(created[0]?.visible).toBe(false);

    vi.advanceTimersByTime(15 * 60_000);
    expect(created[0]?.closed).toBe(true);
    expect(manager.getState(ACCOUNT_A).status).toBe('hibernated');
    expect(created[1]?.closed).toBe(false);

    manager.select(ACCOUNT_A);
    expect(created).toHaveLength(3);
    expect(created[2]?.webContents.loadURL).toHaveBeenCalledWith('https://muse.ai/chat/abc');
  });

  it('akun yang sedang bekerja tidak dihibernasi', () => {
    const { manager, created } = setup(15);
    manager.select(ACCOUNT_A);
    created[0]?.emit('did-stop-loading');
    manager.select(ACCOUNT_B);
    created[0]?.emit('did-start-loading');
    expect(manager.getState(ACCOUNT_A).status).toBe('working');

    vi.advanceTimersByTime(15 * 60_000);
    expect(created[0]?.closed).toBe(false);

    created[0]?.emit('did-stop-loading');
    vi.advanceTimersByTime(15 * 60_000);
    expect(created[0]?.closed).toBe(true);
  });

  it('navigasi di luar allowlist dibuka eksternal, skema berbahaya ditolak', () => {
    const { manager, created, openExternal } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;

    const preventDefault = vi.fn();
    view.listeners.get('will-navigate')?.({ preventDefault }, 'https://contoh.example/');
    expect(preventDefault).toHaveBeenCalled();
    expect(openExternal).toHaveBeenCalledWith('https://contoh.example/');

    const preventFile = vi.fn();
    view.listeners.get('will-navigate')?.({ preventDefault: preventFile }, 'file:///etc/passwd');
    expect(preventFile).toHaveBeenCalled();

    const preventAllowed = vi.fn();
    view.listeners.get('will-navigate')?.(
      { preventDefault: preventAllowed },
      'https://muse.ai/chat',
    );
    expect(preventAllowed).not.toHaveBeenCalled();

    const preventRedirect = vi.fn();
    view.listeners.get('will-redirect')?.(
      { preventDefault: preventRedirect },
      'https://evil.example/',
    );
    expect(preventRedirect).toHaveBeenCalled();

    const popup = view.windowOpenHandler?.({ url: 'https://accounts.google.com/oauth' });
    expect(popup?.action).toBe('allow');
    expect(popup?.overrideBrowserWindowOptions).toMatchObject({
      webPreferences: {
        partition: `persist:acc-${ACCOUNT_A}`,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    expect(openExternal).toHaveBeenCalledTimes(1);
  });

  it('popup konektor dijaga: tanpa popup turunan, navigasi hanya https', () => {
    const { manager, created, openExternal } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;
    const childListeners = new Map<string, (event: unknown, ...args: unknown[]) => void>();
    let childOpenHandler = null as ((details: { url: string }) => { action: string }) | null;
    view.listeners.get('did-create-window')?.(
      {},
      {
        webContents: {
          setWindowOpenHandler: (handler: typeof childOpenHandler) => {
            childOpenHandler = handler;
          },
          on: (event: string, listener: (event: unknown, ...args: unknown[]) => void) => {
            childListeners.set(event, listener);
          },
        },
      },
    );
    expect(childOpenHandler?.({ url: 'https://contoh.example/' })).toEqual({ action: 'deny' });
    expect(openExternal).toHaveBeenCalledWith('https://contoh.example/');
    expect(childOpenHandler?.({ url: 'file:///etc/passwd' })).toEqual({ action: 'deny' });

    const prevent = vi.fn();
    childListeners.get('will-navigate')?.({ preventDefault: prevent }, 'http://contoh.example/');
    expect(prevent).toHaveBeenCalled();
    const allow = vi.fn();
    childListeners.get('will-redirect')?.(
      { preventDefault: allow },
      'https://accounts.google.com/',
    );
    expect(allow).not.toHaveBeenCalled();
    // Jendela anak tanpa webContents tidak membuat error.
    view.listeners.get('did-create-window')?.({}, {});
  });

  it('pelacak dikenal diblokir diam-diam tanpa banner dan tanpa browser eksternal', () => {
    const { manager, created, openExternal } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;
    const tracker = 'https://12919106.fls.doubleclick.net/activityi;src=1';

    const preventNavigate = vi.fn();
    view.listeners.get('will-navigate')?.({ preventDefault: preventNavigate }, tracker);
    expect(preventNavigate).toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
    expect(manager.getState(ACCOUNT_A).blockedHost).toBeNull();

    const preventRedirect = vi.fn();
    view.listeners.get('will-redirect')?.({ preventDefault: preventRedirect }, tracker);
    expect(preventRedirect).toHaveBeenCalled();
    expect(manager.getState(ACCOUNT_A).blockedHost).toBeNull();

    expect(view.windowOpenHandler?.({ url: tracker })).toEqual({ action: 'deny' });
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('pintasan Ctrl+angka dan zoom dari dalam view', () => {
    const { manager, created, emitShortcut, persistZoom } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;
    const preventDefault = vi.fn();

    view.listeners.get('before-input-event')?.(
      { preventDefault },
      { type: 'keyDown', key: '2', control: true },
    );
    expect(emitShortcut).toHaveBeenCalledWith(1);
    expect(preventDefault).toHaveBeenCalled();

    view.listeners.get('before-input-event')?.(
      { preventDefault },
      { type: 'keyDown', key: '=', control: true },
    );
    expect(manager.getState(ACCOUNT_A).zoomFactor).toBe(1.1);
    expect(persistZoom).toHaveBeenCalledWith(ACCOUNT_A, 1.1);

    expect(manager.zoom('reset')?.zoomFactor).toBe(1);
    expect(manager.zoom('out')?.zoomFactor).toBe(0.9);
  });

  it('overlay mengambil snapshot dan menyembunyikan view', async () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    const result = await manager.setOverlay(true);
    expect(result.snapshotDataUrl).toContain('data:image/png');
    expect(created[0]?.visible).toBe(false);
    await manager.setOverlay(false);
    expect(created[0]?.visible).toBe(true);
  });

  it('render-process-gone reload dengan backoff maksimal 3 kali lalu error', () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      view.emit('render-process-gone', { reason: 'crashed' });
      vi.advanceTimersByTime(1000 * 2 ** attempt);
    }
    expect(view.webContents.reload).toHaveBeenCalledTimes(3);

    view.emit('render-process-gone', { reason: 'crashed' });
    expect(manager.getState(ACCOUNT_A).status).toBe('error');
  });

  it('did-fail-load membedakan offline dan error, abort diabaikan', () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    const view = created[0]!;

    view.listeners.get('did-fail-load')?.({}, -106, 'offline', 'https://muse.ai', true);
    expect(manager.getState(ACCOUNT_A).status).toBe('offline');

    view.listeners.get('did-fail-load')?.({}, -3, 'aborted', 'https://muse.ai', true);
    expect(manager.getState(ACCOUNT_A).status).toBe('offline');

    view.listeners.get('did-fail-load')?.({}, -200, 'cert', 'https://muse.ai', true);
    expect(manager.getState(ACCOUNT_A).status).toBe('error');
  });

  it('destroyAccount menutup view dan membersihkan state', () => {
    const { manager, created, host } = setup();
    manager.select(ACCOUNT_A);
    manager.destroyAccount(ACCOUNT_A);
    expect(created[0]?.closed).toBe(true);
    expect(host.removeChildView).toHaveBeenCalled();
    expect(manager.activeId).toBeNull();
    expect(manager.getState(ACCOUNT_A).status).toBe('not-created');
  });
});

describe('ViewManager navigasi dan tepi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('aksi navigasi diteruskan ke view aktif', () => {
    const { manager, created } = setup();
    expect(manager.navigate('back')).toBeNull();
    manager.select(ACCOUNT_A);
    const view = created[0]!;
    manager.navigate('back');
    expect(view.webContents.navigationHistory.goBack).toHaveBeenCalled();
    manager.navigate('forward');
    expect(view.webContents.navigationHistory.goForward).not.toHaveBeenCalled();
    manager.navigate('reload');
    expect(view.webContents.reload).toHaveBeenCalled();
    manager.navigate('home');
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://muse.ai');
    manager.navigate('retry');
    expect(view.webContents.reload).toHaveBeenCalledTimes(2);
  });

  it('select null menyembunyikan view dan hibernasi akun aktif ditolak', () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    expect(manager.hibernate(ACCOUNT_A).status).not.toBe('hibernated');
    created[0]?.emit('did-stop-loading');
    expect(manager.select(null)).toBeNull();
    expect(created[0]?.visible).toBe(false);
    expect(manager.hibernate(ACCOUNT_A).status).toBe('hibernated');
  });

  it('sertifikat ditandai dan dispose menutup semua view', () => {
    const { manager, created } = setup();
    manager.select(ACCOUNT_A);
    expect(manager.markCertificateWarning(created[0]?.webContents)).toBe(true);
    expect(manager.getState(ACCOUNT_A).certificateWarning).toBe(true);
    expect(manager.markCertificateWarning({})).toBe(false);
    manager.dispose();
    expect(created[0]?.closed).toBe(true);
    expect(manager.activeId).toBeNull();
  });
});
