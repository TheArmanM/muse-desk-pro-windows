import type { Bootstrap, MetadataTransferResult } from '@shared/schemas';
import {
  AccountNotFoundError,
  ReorderConflictError,
  type AccountsService,
} from '@main/services/accounts-service';
import type { SettingsService } from '@main/services/settings-service';
import type { SessionService } from '@main/services/session-service';
import type { Logger } from '@main/logging/logger';
import type { ViewManager } from '@main/services/views/view-manager';
import type { UsageService } from '@main/services/usage/usage-service';
import type { NetworkService } from '@main/services/network/network-service';
import type { UpdaterService } from '@main/services/updater/updater-service';
import { IpcDomainError, type IpcHandlers } from './register';

export interface HandlerDependencies {
  accounts: AccountsService;
  settings: SettingsService;
  sessions: SessionService;
  logger: Logger;
  appVersion: string;
  databaseRecovered: boolean;
  /** Mengirim delta state per bagian ke renderer. */
  emitAccountsChanged: () => void;
  emitSettingsChanged: () => void;
  views: ViewManager;
  usage: UsageService;
  network: NetworkService;
  updater: UpdaterService;
  exportMetadata: () => Promise<MetadataTransferResult>;
  importMetadata: () => Promise<MetadataTransferResult>;
  importLegacyAccounts: () => Promise<MetadataTransferResult>;
  openLogsFolder: () => Promise<{ opened: boolean }>;
  exportDiagnostics: () => Promise<MetadataTransferResult>;
  onSettingsUpdated?: () => void;
}

function mapDomainError(error: unknown): never {
  if (error instanceof AccountNotFoundError) {
    throw new IpcDomainError('NOT_FOUND', error.message);
  }
  if (error instanceof ReorderConflictError) {
    throw new IpcDomainError('CONFLICT', error.message);
  }
  throw error;
}

export function createIpcHandlers(deps: HandlerDependencies): IpcHandlers {
  return {
    getBootstrap: (): Bootstrap => {
      const accounts = deps.accounts.list();
      return {
        appVersion: deps.appVersion,
        accounts,
        settings: deps.settings.get(),
        databaseRecovered: deps.databaseRecovered,
        viewStates: accounts.map((account) => deps.views.getState(account.id)),
      };
    },

    listAccounts: () => deps.accounts.list(),

    createAccount: (input) => {
      const account = deps.accounts.create(input);
      deps.emitAccountsChanged();
      return account;
    },

    updateAccount: (input) => {
      try {
        const account = deps.accounts.update(input);
        deps.emitAccountsChanged();
        return account;
      } catch (error) {
        return mapDomainError(error);
      }
    },

    deleteAccount: async (input) => {
      const existing = deps.accounts.getById(input.id);
      if (!existing) {
        throw new IpcDomainError('NOT_FOUND', `Akun tidak ditemukan: ${input.id}`);
      }
      // Tutup view dulu, lalu bersihkan partisi sesi agar data login
      // tidak tertinggal bila penghapusan baris akun gagal di tengah jalan.
      deps.views.destroyAccount(input.id);
      await deps.sessions.clearSession(input.id);
      try {
        deps.accounts.delete(input.id);
      } catch (error) {
        return mapDomainError(error);
      }
      deps.emitAccountsChanged();
      deps.logger.info('Akun dihapus beserta partisinya', { accountId: input.id });
      return { deletedId: input.id };
    },

    reorderAccounts: (input) => {
      try {
        const accounts = deps.accounts.reorder(input.orderedIds);
        deps.emitAccountsChanged();
        return accounts;
      } catch (error) {
        return mapDomainError(error);
      }
    },

    clearSession: async (input) => {
      if (!deps.accounts.getById(input.id)) {
        throw new IpcDomainError('NOT_FOUND', `Akun tidak ditemukan: ${input.id}`);
      }
      deps.views.destroyAccount(input.id);
      await deps.sessions.clearSession(input.id);
      return { clearedId: input.id };
    },

    getSettings: () => deps.settings.get(),

    updateSettings: (input) => {
      const settings = deps.settings.update(input);
      deps.emitSettingsChanged();
      deps.onSettingsUpdated?.();
      return settings;
    },

    selectView: (input) => {
      if (input.accountId !== null && !deps.accounts.getById(input.accountId)) {
        throw new IpcDomainError('NOT_FOUND', `Akun tidak ditemukan: ${input.accountId}`);
      }
      return deps.views.select(input.accountId);
    },

    setViewBounds: (input) => {
      deps.views.setBounds(input.bounds);
      return { applied: true };
    },

    navigateView: (input) => deps.views.navigate(input.action),

    zoomView: (input) => deps.views.zoom(input.action),

    hibernateView: (input) => {
      if (!deps.accounts.getById(input.accountId)) {
        throw new IpcDomainError('NOT_FOUND', `Akun tidak ditemukan: ${input.accountId}`);
      }
      return deps.views.hibernate(input.accountId);
    },

    setOverlay: (input) => deps.views.setOverlay(input.open),

    getMonitors: () => deps.usage.listMonitors(deps.accounts.list().map((account) => account.id)),

    getUsageHistory: (input) => {
      if (!deps.accounts.getById(input.accountId)) {
        throw new IpcDomainError('NOT_FOUND', `Akun tidak ditemukan: ${input.accountId}`);
      }
      return deps.usage.getHistory(input.accountId, input.days);
    },

    getNetworkStatus: () => deps.network.getStatus(),

    getUpdateState: () => deps.updater.getState(),
    checkForUpdates: () => deps.updater.check(),
    downloadUpdate: () => deps.updater.download(),
    installUpdate: () => deps.updater.install(),

    exportMetadata: () => deps.exportMetadata(),
    importMetadata: () => deps.importMetadata(),
    importLegacyAccounts: () => deps.importLegacyAccounts(),
    openLogsFolder: () => deps.openLogsFolder(),
    exportDiagnostics: () => deps.exportDiagnostics(),
  };
}
