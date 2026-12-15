import { create } from 'zustand';
import type {
  Account,
  AccountMonitor,
  NetworkStatus,
  Settings,
  UpdateState,
  ViewState,
} from '@shared/schemas';

export type BootstrapStatus = 'loading' | 'ready' | 'error';

interface AppStore {
  status: BootstrapStatus;
  appVersion: string;
  accounts: Account[];
  settings: Settings | null;
  databaseRecovered: boolean;
  viewStates: Record<string, ViewState>;
  activeAccountId: string | null;
  errorMessage: string | null;
  downloadMessage: string | null;
  monitors: Record<string, AccountMonitor>;
  network: NetworkStatus | null;
  update: UpdateState | null;
  load: () => Promise<void>;
  selectAccount: (accountId: string | null) => Promise<void>;
  createAccount: (name: string) => Promise<boolean>;
  deleteAccount: (accountId: string) => Promise<void>;
  clearSession: (accountId: string) => Promise<void>;
  applyViewState: (viewState: ViewState) => void;
  applyAccounts: (accounts: Account[]) => void;
  setDownloadMessage: (message: string | null) => void;
  applyMonitor: (monitor: AccountMonitor) => void;
  applySettings: (settings: Settings) => void;
  refreshMonitors: () => Promise<void>;
  refreshNetwork: () => Promise<void>;
  refreshUpdate: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  reorderAccounts: (orderedIds: string[]) => Promise<void>;
  saveAccount: (input: {
    id?: string | undefined;
    name: string;
    role: string;
    icon: Account['icon'];
    color: string;
    groupName: string | null;
  }) => Promise<boolean>;
}

export const useAppStore = create<AppStore>((set, get) => ({
  status: 'loading',
  appVersion: '',
  accounts: [],
  settings: null,
  databaseRecovered: false,
  viewStates: {},
  activeAccountId: null,
  errorMessage: null,
  downloadMessage: null,
  monitors: {},
  network: null,
  update: null,

  load: async () => {
    set({ status: 'loading', errorMessage: null });
    const result = await window.museDeck.getBootstrap();
    if (result.ok) {
      set({
        status: 'ready',
        appVersion: result.data.appVersion,
        accounts: result.data.accounts,
        settings: result.data.settings,
        databaseRecovered: result.data.databaseRecovered,
        viewStates: Object.fromEntries(
          result.data.viewStates.map((viewState) => [viewState.accountId, viewState]),
        ),
        errorMessage: null,
      });
    } else {
      set({ status: 'error', errorMessage: result.error.message });
    }
  },

  selectAccount: async (accountId) => {
    set({ activeAccountId: accountId });
    const result = await window.museDeck.selectView(accountId);
    if (result.ok && result.data) {
      get().applyViewState(result.data);
    }
  },

  createAccount: async (name) => {
    const result = await window.museDeck.createAccount({
      name,
      role: '',
      icon: 'bot',
      color: '#7c5cff',
      groupName: null,
    });
    if (!result.ok) {
      set({ errorMessage: result.error.message });
      return false;
    }
    await get().selectAccount(result.data.id);
    return true;
  },

  deleteAccount: async (accountId) => {
    const result = await window.museDeck.deleteAccount(accountId);
    if (result.ok && get().activeAccountId === accountId) {
      set({ activeAccountId: null });
    }
  },

  clearSession: async (accountId) => {
    const result = await window.museDeck.clearSession(accountId);
    if (result.ok && get().activeAccountId === accountId) {
      // Muat ulang view agar halaman login resmi tampil lagi.
      await get().selectAccount(accountId);
    }
  },

  applyViewState: (viewState) =>
    set((state) => ({
      viewStates: { ...state.viewStates, [viewState.accountId]: viewState },
    })),

  applyAccounts: (accounts) => set({ accounts }),

  setDownloadMessage: (downloadMessage) => set({ downloadMessage }),

  applyMonitor: (monitor) =>
    set((state) => ({ monitors: { ...state.monitors, [monitor.accountId]: monitor } })),

  applySettings: (settings) => set({ settings }),

  refreshMonitors: async () => {
    const result = await window.museDeck.getMonitors();
    if (result.ok) {
      set({
        monitors: Object.fromEntries(result.data.map((monitor) => [monitor.accountId, monitor])),
      });
    }
  },

  refreshNetwork: async () => {
    const result = await window.museDeck.getNetworkStatus();
    if (result.ok) {
      set({ network: result.data });
    }
  },

  refreshUpdate: async () => {
    const result = await window.museDeck.getUpdateState();
    if (result.ok) {
      set({ update: result.data });
    }
  },

  updateSettings: async (patch) => {
    const result = await window.museDeck.updateSettings({ patch });
    if (result.ok) {
      set({ settings: result.data });
    }
  },

  reorderAccounts: async (orderedIds) => {
    const result = await window.museDeck.reorderAccounts(orderedIds);
    if (result.ok) {
      set({ accounts: result.data });
    }
  },

  saveAccount: async (input) => {
    const result = input.id
      ? await window.museDeck.updateAccount({
          id: input.id,
          patch: {
            name: input.name,
            role: input.role,
            icon: input.icon,
            color: input.color,
            groupName: input.groupName,
          },
        })
      : await window.museDeck.createAccount({
          name: input.name,
          role: input.role,
          icon: input.icon,
          color: input.color,
          groupName: input.groupName,
        });
    if (!result.ok) {
      set({ errorMessage: result.error.message });
      return false;
    }
    if (!input.id) {
      await get().selectAccount(result.data.id);
    }
    return true;
  },
}));
