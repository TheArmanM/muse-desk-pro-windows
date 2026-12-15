import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  Home,
  Info,
  Layers,
  LayoutDashboard,
  LogOut,
  MessagesSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCw,
  Settings as SettingsIcon,
  Trash2,
  TriangleAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Account } from '@shared/schemas';
import { AccountIcon } from '@renderer/components/AccountIcon';
import { DashboardPage } from '@renderer/features/dashboard/DashboardPage';
import { MonitorPage } from '@renderer/features/monitor/MonitorPage';
import { SettingsPage } from '@renderer/features/settings/SettingsPage';
import { AboutPage } from '@renderer/features/about/AboutPage';
import {
  AccountFormPage,
  emptyAccountForm,
  formFromAccount,
  type AccountFormState,
} from '@renderer/features/agents/AccountFormPage';
import { applyTheme } from './theme';
import { useAppStore } from './store';

type Page = 'chat' | 'dashboard' | 'monitor' | 'settings' | 'about' | 'account-form';

/**
 * Shell utama: sidebar akun (dapat diciutkan, urutan dapat diseret),
 * halaman dasbor/monitor/pengaturan/tentang, dan slot view Muse.
 * Bounds slot diukur renderer dan dikirim ke main maksimal sekali per
 * frame; main hanya menerapkannya ke WebContentsView aktif.
 */
export function App(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const status = useAppStore((state) => state.status);
  const accounts = useAppStore((state) => state.accounts);
  const settings = useAppStore((state) => state.settings);
  const viewStates = useAppStore((state) => state.viewStates);
  const activeAccountId = useAppStore((state) => state.activeAccountId);
  const databaseRecovered = useAppStore((state) => state.databaseRecovered);
  const downloadMessage = useAppStore((state) => state.downloadMessage);
  const load = useAppStore((state) => state.load);
  const selectAccount = useAppStore((state) => state.selectAccount);
  const deleteAccount = useAppStore((state) => state.deleteAccount);
  const clearSession = useAppStore((state) => state.clearSession);
  const applyViewState = useAppStore((state) => state.applyViewState);
  const applyAccounts = useAppStore((state) => state.applyAccounts);
  const applySettings = useAppStore((state) => state.applySettings);
  const applyMonitor = useAppStore((state) => state.applyMonitor);
  const setDownloadMessage = useAppStore((state) => state.setDownloadMessage);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const reorderAccounts = useAppStore((state) => state.reorderAccounts);

  const slotRef = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState<Page>('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [accountForm, setAccountForm] = useState<AccountFormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [onboardingName, setOnboardingName] = useState('');
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  const activeViewState = activeAccountId ? viewStates[activeAccountId] : undefined;
  const sidebarCollapsed = collapsed || narrow;
  const showOnboarding =
    status === 'ready' && settings !== null && settings.displayName === null && !onboardingDone;

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (settings) {
      applyTheme(settings);
      void i18n.changeLanguage(settings.language);
    }
  }, [settings, i18n]);

  useEffect(() => {
    const onResize = (): void => setNarrow(window.innerWidth < 900);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const offAccounts = window.museDeck.onAccountsChanged(({ accounts: next }) =>
      applyAccounts(next),
    );
    const offSettings = window.museDeck.onSettingsChanged(({ settings: next }) =>
      applySettings(next),
    );
    const offViewState = window.museDeck.onViewStateChanged(({ viewState }) =>
      applyViewState(viewState),
    );
    const offMonitor = window.museDeck.onMonitorChanged(({ monitor }) => applyMonitor(monitor));
    const offNetwork = window.museDeck.onNetworkChanged(({ network }) =>
      useAppStore.setState({ network }),
    );
    const offUpdate = window.museDeck.onUpdateChanged(({ update }) =>
      useAppStore.setState({ update }),
    );
    const offShortcut = window.museDeck.onShortcutSwitchAccount(({ index }) => {
      const account = useAppStore.getState().accounts[index];
      if (account) {
        setPage('chat');
        void useAppStore.getState().selectAccount(account.id);
      }
    });
    const offDownload = window.museDeck.onDownloadCompleted(({ filename, success }) => {
      setDownloadMessage(
        success ? t('downloadDone', { filename }) : t('downloadFailed', { filename }),
      );
    });
    return () => {
      offAccounts();
      offSettings();
      offViewState();
      offMonitor();
      offNetwork();
      offUpdate();
      offShortcut();
      offDownload();
    };
  }, [applyAccounts, applySettings, applyViewState, applyMonitor, setDownloadMessage, t]);

  // View native hanya tampil di halaman chat; halaman lain menyembunyikannya.
  useEffect(() => {
    if (status !== 'ready') {
      return;
    }
    if (page === 'chat' && activeAccountId) {
      void selectAccount(activeAccountId);
    } else {
      void window.museDeck.selectView(null);
    }
    // selectAccount stabil dari store; activeAccountId sengaja tidak memicu
    // ulang karena pemilihan akun sudah memanggil selectAccount sendiri.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) {
      return;
    }
    let frame = 0;
    const sendBounds = (): void => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = slot.getBoundingClientRect();
        void window.museDeck.setViewBounds({
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      });
    };
    const observer = new ResizeObserver(sendBounds);
    observer.observe(slot);
    window.addEventListener('resize', sendBounds);
    sendBounds();
    // Transisi lebar sidebar: kirim ulang bounds final setelah transisi
    // selesai, agar view native tidak tertinggal menutupi sidebar.
    const settleTimer = window.setTimeout(sendBounds, 300);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener('resize', sendBounds);
    };
  }, [status, page, sidebarCollapsed]);

  const openOverlay = useCallback(async (): Promise<void> => {
    await window.museDeck.setOverlay(true);
  }, []);

  const closeOverlay = useCallback(async (): Promise<void> => {
    await window.museDeck.setOverlay(false);
  }, []);

  const openAccount = useCallback(
    (accountId: string): void => {
      setPage('chat');
      void selectAccount(accountId);
    },
    [selectAccount],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const modifier = settings?.switchAccountModifier ?? 'ctrl';
      const modifierPressed = modifier === 'ctrl' ? event.ctrlKey : event.altKey;
      const paletteKey = settings?.commandPaletteShortcut === 'ctrl+p' ? 'p' : 'k';
      if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === paletteKey) {
        event.preventDefault();
        void openOverlay().then(() => setPaletteOpen(true));
        return;
      }
      if (!modifierPressed || event.altKey === event.ctrlKey) {
        if (event.ctrlKey && !event.altKey) {
          if (event.key === '=' || event.key === '+') {
            event.preventDefault();
            void window.museDeck.zoomView('in');
          } else if (event.key === '-') {
            event.preventDefault();
            void window.museDeck.zoomView('out');
          } else if (event.key === '0') {
            event.preventDefault();
            void window.museDeck.zoomView('reset');
          }
        }
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const account = accounts[Number(event.key) - 1];
        if (account) {
          event.preventDefault();
          openAccount(account.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accounts, settings, openAccount, openOverlay]);

  const groupedAccounts = useMemo(() => {
    const groups = new Map<string, Account[]>();
    for (const account of accounts) {
      const key = account.groupName ?? '';
      groups.set(key, [...(groups.get(key) ?? []), account]);
    }
    return [...groups.entries()];
  }, [accounts]);

  const paletteItems = useMemo(() => {
    const query = paletteQuery.trim().toLowerCase();
    const accountItems = accounts.map((account) => ({
      id: `account-${account.id}`,
      label: account.name,
      action: () => openAccount(account.id),
    }));
    const pageItems = (
      [
        ['dashboard', t('dashboard')],
        ['monitor', t('monitor')],
        ['settings', t('settings')],
        ['about', t('about')],
      ] as [Page, string][]
    ).map(([target, label]) => ({
      id: `page-${target}`,
      label,
      action: () => setPage(target),
    }));
    return [...accountItems, ...pageItems].filter((item) =>
      item.label.toLowerCase().includes(query),
    );
  }, [accounts, paletteQuery, openAccount, t]);

  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center px-6" aria-busy="true">
        <div className="w-full max-w-md space-y-3" aria-label={t('loading')}>
          <div className="h-5 w-2/3 animate-pulse rounded bg-[var(--color-border)]" />
          <div className="h-4 w-full animate-pulse rounded bg-[var(--color-border)]" />
          <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
        </div>
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <div role="alert" className="space-y-4 text-center">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert aria-hidden="true" size={18} />
            {t('loadError')}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white"
          >
            {t('retry')}
          </button>
        </div>
      </main>
    );
  }

  const zoomPercent = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(activeViewState?.zoomFactor ?? 1);

  const navItems: { page: Page; label: string; icon: React.ReactNode }[] = [
    { page: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard size={18} /> },
    { page: 'chat', label: t('chat'), icon: <MessagesSquare size={18} /> },
    { page: 'monitor', label: t('monitor'), icon: <Activity size={18} /> },
    { page: 'settings', label: t('settings'), icon: <SettingsIcon size={18} /> },
    { page: 'about', label: t('about'), icon: <Info size={18} /> },
  ];

  return (
    <div className="flex h-screen w-full overflow-hidden">
      <aside
        className="flex shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface)] transition-[width]"
        style={{
          width: sidebarCollapsed ? 'var(--sidebar-width-collapsed)' : 'var(--sidebar-width)',
        }}
      >
        <div
          className={`flex border-b border-[var(--color-border)] p-3 ${
            sidebarCollapsed ? 'flex-col items-center gap-2' : 'items-center gap-3'
          }`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)] text-white">
            <Layers aria-hidden="true" size={20} />
          </span>
          {!sidebarCollapsed ? (
            <h1 className="min-w-0 flex-1 truncate font-semibold">{t('appName')}</h1>
          ) : null}
          <button
            type="button"
            aria-label={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            onClick={() => setCollapsed(!collapsed)}
            className="rounded-md p-1.5"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen aria-hidden="true" size={16} />
            ) : (
              <PanelLeftClose aria-hidden="true" size={16} />
            )}
          </button>
        </div>

        <nav aria-label={t('dashboard')} className="space-y-1 p-2">
          {navItems.map((item) => (
            <button
              key={item.page}
              type="button"
              aria-current={page === item.page ? 'page' : undefined}
              title={item.label}
              onClick={() => setPage(item.page)}
              className={`flex w-full items-center rounded-lg py-2 text-sm ${sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-2'} ${page === item.page ? 'bg-[var(--color-bg)] font-medium' : ''}`}
            >
              <span aria-hidden="true">{item.icon}</span>
              {!sidebarCollapsed ? item.label : null}
            </button>
          ))}
        </nav>

        <div
          className={`flex items-center px-3 pt-2 ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}
        >
          {!sidebarCollapsed ? (
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              {t('accounts')}
            </h2>
          ) : null}
          <button
            type="button"
            aria-label={t('addAccount')}
            title={t('addAccount')}
            onClick={() => {
              setAccountForm(emptyAccountForm());
              setPage('account-form');
            }}
            className="rounded-md bg-[var(--color-accent)] p-1.5 text-white"
          >
            <Plus aria-hidden="true" size={16} />
          </button>
        </div>

        <nav aria-label={t('accounts')} className="flex-1 overflow-y-auto p-2">
          {accounts.length === 0 && !sidebarCollapsed ? (
            <p className="p-2 text-sm text-[var(--color-muted)]">{t('noAccounts')}</p>
          ) : null}
          {groupedAccounts.map(([groupName, groupAccounts]) => (
            <div key={groupName || '__none'}>
              {groupName && !sidebarCollapsed ? (
                <p className="px-2 pb-1 pt-3 text-xs font-medium text-[var(--color-muted)]">
                  {groupName}
                </p>
              ) : null}
              {groupAccounts.map((account) => {
                const index = accounts.indexOf(account);
                const viewState = viewStates[account.id];
                const isActive = account.id === activeAccountId && page === 'chat';
                return (
                  <div
                    key={account.id}
                    draggable={!sidebarCollapsed}
                    onDragStart={() => setDragId(account.id)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => {
                      if (!dragId || dragId === account.id) {
                        return;
                      }
                      const ids = accounts.map((item) => item.id);
                      const from = ids.indexOf(dragId);
                      const to = ids.indexOf(account.id);
                      ids.splice(to, 0, ids.splice(from, 1)[0]!);
                      setDragId(null);
                      void reorderAccounts(ids);
                    }}
                    className={`rounded-lg px-1 py-0.5 ${isActive ? 'bg-[var(--color-bg)]' : ''}`}
                  >
                    <div className="flex items-center">
                      {!sidebarCollapsed ? (
                        <span
                          aria-hidden="true"
                          title={t('dragToReorder')}
                          className="cursor-grab text-[var(--color-muted)]"
                        >
                          <GripVertical size={14} />
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openAccount(account.id)}
                        aria-current={isActive ? 'true' : undefined}
                        title={`${account.name} (${(settings?.switchAccountModifier ?? 'ctrl') === 'ctrl' ? 'Ctrl' : 'Alt'}+${index + 1})`}
                        className={`flex min-w-0 flex-1 items-center rounded-md py-1.5 text-sm ${sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-1 text-left'}`}
                      >
                        <AccountIcon icon={account.icon} color={account.color} size={16} />
                        {!sidebarCollapsed ? (
                          <>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{account.name}</span>
                              <span className="block truncate text-xs text-[var(--color-muted)]">
                                {t(`status.${viewState?.status ?? 'not-created'}`)}
                              </span>
                            </span>
                            {index < 9 ? (
                              <span className="text-xs text-[var(--color-muted)]">
                                {(settings?.switchAccountModifier ?? 'ctrl') === 'ctrl'
                                  ? 'Ctrl'
                                  : 'Alt'}
                                +{index + 1}
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </button>
                    </div>
                    {!sidebarCollapsed ? (
                      <div className="flex justify-end gap-0.5 pb-1">
                        <IconAction
                          label={`${t('editAccount')}: ${account.name}`}
                          onClick={() => {
                            setAccountForm(formFromAccount(account));
                            setPage('account-form');
                          }}
                        >
                          <Pencil size={13} />
                        </IconAction>
                        <IconAction
                          label={`${t('hibernate')}: ${account.name}`}
                          onClick={() => void window.museDeck.hibernateView(account.id)}
                        >
                          <Moon size={13} />
                        </IconAction>
                        <IconAction
                          label={`${t('clearSession')}: ${account.name}`}
                          onClick={() => void clearSession(account.id)}
                        >
                          <LogOut size={13} />
                        </IconAction>
                        <IconAction
                          label={`${t('deleteAccount')}: ${account.name}`}
                          onClick={() => void openOverlay().then(() => setDeleteTarget(account))}
                        >
                          <Trash2 size={13} />
                        </IconAction>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        {page === 'chat' ? (
          <div className="flex items-center gap-1 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2">
            <ToolbarButton
              label={t('back')}
              disabled={!activeViewState?.canGoBack}
              onClick={() => void window.museDeck.navigateView('back')}
            >
              <ArrowLeft aria-hidden="true" size={16} />
            </ToolbarButton>
            <ToolbarButton
              label={t('forward')}
              disabled={!activeViewState?.canGoForward}
              onClick={() => void window.museDeck.navigateView('forward')}
            >
              <ArrowRight aria-hidden="true" size={16} />
            </ToolbarButton>
            <ToolbarButton
              label={t('reload')}
              disabled={!activeAccountId}
              onClick={() => void window.museDeck.navigateView('reload')}
            >
              <RotateCw aria-hidden="true" size={16} />
            </ToolbarButton>
            <ToolbarButton
              label={t('home')}
              disabled={!activeAccountId}
              onClick={() => void window.museDeck.navigateView('home')}
            >
              <Home aria-hidden="true" size={16} />
            </ToolbarButton>
            <span className="mx-2 min-w-0 flex-1 truncate text-sm text-[var(--color-muted)]">
              {activeViewState?.host ?? ''}
            </span>
            <ToolbarButton
              label={t('zoomOut')}
              disabled={!activeAccountId}
              onClick={() => void window.museDeck.zoomView('out')}
            >
              <ZoomOut aria-hidden="true" size={16} />
            </ToolbarButton>
            <button
              type="button"
              title={t('zoomReset')}
              disabled={!activeAccountId}
              onClick={() => void window.museDeck.zoomView('reset')}
              className="rounded-md px-2 py-1 text-sm disabled:opacity-40"
            >
              {zoomPercent}
            </button>
            <ToolbarButton
              label={t('zoomIn')}
              disabled={!activeAccountId}
              onClick={() => void window.museDeck.zoomView('in')}
            >
              <ZoomIn aria-hidden="true" size={16} />
            </ToolbarButton>
          </div>
        ) : null}

        {databaseRecovered ? (
          <p
            role="alert"
            className="flex items-start gap-2 border-b border-[var(--color-border)] px-4 py-2 text-sm"
          >
            <TriangleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
            {t('databaseRecovered')}
          </p>
        ) : null}
        {activeViewState?.certificateWarning && page === 'chat' ? (
          <p role="alert" className="border-b border-[var(--color-border)] px-4 py-2 text-sm">
            {t('certificateWarning')}
          </p>
        ) : null}
        {activeViewState?.blockedHost && page === 'chat' ? (
          <p role="alert" className="border-b border-[var(--color-border)] px-4 py-2 text-sm">
            {t('blockedHost', { host: activeViewState.blockedHost })}
          </p>
        ) : null}
        {downloadMessage ? (
          <p role="status" className="border-b border-[var(--color-border)] px-4 py-2 text-sm">
            {downloadMessage}
          </p>
        ) : null}
        {page === 'chat' &&
        (activeViewState?.status === 'offline' || activeViewState?.status === 'error') ? (
          <div className="flex items-center justify-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm">
            <span>{activeViewState.status === 'offline' ? t('offline') : t('viewError')}</span>
            <button
              type="button"
              onClick={() => void window.museDeck.navigateView('retry')}
              className="rounded-lg bg-[var(--color-accent)] px-3 py-1 font-medium text-white"
            >
              {t('retry')}
            </button>
          </div>
        ) : null}

        {page === 'chat' ? (
          <div ref={slotRef} className="relative min-h-0 flex-1">
            {!activeAccountId ? (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-[var(--color-muted)]">
                {accounts.length === 0 ? t('noAccounts') : t('viewSlotEmpty')}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {page === 'dashboard' ? <DashboardPage onOpenAccount={openAccount} /> : null}
            {page === 'monitor' ? <MonitorPage /> : null}
            {page === 'settings' ? <SettingsPage /> : null}
            {page === 'about' ? <AboutPage /> : null}
            {page === 'account-form' && accountForm ? (
              <AccountFormPage
                form={accountForm}
                onCancel={() => {
                  setAccountForm(null);
                  setPage('dashboard');
                }}
                onSaved={(accountId, isNew) => {
                  setAccountForm(null);
                  if (isNew) {
                    openAccount(accountId);
                  } else {
                    setPage('dashboard');
                  }
                }}
              />
            ) : null}
          </div>
        )}
      </section>

      <Dialog.Root
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            void closeOverlay();
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-6 shadow-xl">
            <Dialog.Title className="text-lg font-semibold">{t('deleteConfirmTitle')}</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-[var(--color-muted)]">
              {deleteTarget ? t('confirmDelete', { name: deleteTarget.name }) : ''}
            </Dialog.Description>
            <div className="mt-4 flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
                >
                  {t('cancel')}
                </button>
              </Dialog.Close>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  if (deleteTarget) {
                    void deleteAccount(deleteTarget.id);
                  }
                  setDeleteTarget(null);
                  void closeOverlay();
                }}
                className="rounded-lg bg-[var(--color-danger)] px-4 py-2 text-sm font-medium text-white"
              >
                {t('deleteAccount')}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={paletteOpen}
        onOpenChange={(open) => {
          setPaletteOpen(open);
          if (!open) {
            setPaletteQuery('');
            void closeOverlay();
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/40" />
          <Dialog.Content
            aria-label={t('commandPalette')}
            className="fixed left-1/2 top-24 w-[min(92vw,32rem)] -translate-x-1/2 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-3 shadow-xl"
          >
            <Dialog.Title className="sr-only">{t('commandPalette')}</Dialog.Title>
            <input
              autoFocus
              value={paletteQuery}
              onChange={(event) => setPaletteQuery(event.target.value)}
              placeholder={t('searchCommand')}
              aria-label={t('searchCommand')}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && paletteItems[0]) {
                  paletteItems[0].action();
                  setPaletteOpen(false);
                  setPaletteQuery('');
                  void closeOverlay();
                }
              }}
            />
            <ul className="mt-2 max-h-72 overflow-y-auto">
              {paletteItems.length === 0 ? (
                <li className="px-3 py-2 text-sm text-[var(--color-muted)]">{t('noResults')}</li>
              ) : (
                paletteItems.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--color-bg)]"
                      onClick={() => {
                        item.action();
                        setPaletteOpen(false);
                        setPaletteQuery('');
                        void closeOverlay();
                      }}
                    >
                      {item.label}
                    </button>
                  </li>
                ))
              )}
            </ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={showOnboarding}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-6 shadow-xl">
            <Dialog.Title className="text-lg font-semibold">{t('onboardingTitle')}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-[var(--color-muted)]">
              {t('onboardingHint')}
            </Dialog.Description>
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                const name = onboardingName.trim();
                if (name) {
                  void updateSettings({ displayName: name });
                }
                setOnboardingDone(true);
              }}
            >
              <label className="block text-sm">
                {t('onboardingQuestion')}
                <input
                  autoFocus
                  maxLength={80}
                  value={onboardingName}
                  onChange={(event) => setOnboardingName(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOnboardingDone(true)}
                  className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
                >
                  {t('skip')}
                </button>
                <button
                  type="submit"
                  disabled={!onboardingName.trim()}
                  className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {t('save')}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function ToolbarButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="rounded-md p-2 disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

function IconAction(props: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      onClick={props.onClick}
      className="rounded p-1 text-[var(--color-muted)]"
    >
      {props.children}
    </button>
  );
}
