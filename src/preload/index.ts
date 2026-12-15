import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { ipcContract, ipcEvents, type MuseDeckApi } from '@shared/ipc-contract';
import type { z } from 'zod';

function subscribe<Payload>(
  channel: string,
  payloadSchema: z.ZodType<Payload>,
  callback: (payload: Payload) => void,
): () => void {
  const listener = (_event: IpcRendererEvent, payload: unknown): void => {
    const parsed = payloadSchema.safeParse(payload);
    if (parsed.success) {
      callback(parsed.data);
    }
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

/**
 * Preload hanya mengekspos fungsi spesifik bertipe.
 * ipcRenderer mentah tidak pernah diteruskan ke renderer.
 */
const api: MuseDeckApi = {
  getBootstrap: () => ipcRenderer.invoke(ipcContract.getBootstrap.channel, {}),
  listAccounts: () => ipcRenderer.invoke(ipcContract.listAccounts.channel, {}),
  createAccount: (input) => ipcRenderer.invoke(ipcContract.createAccount.channel, input),
  updateAccount: (input) => ipcRenderer.invoke(ipcContract.updateAccount.channel, input),
  deleteAccount: (id) => ipcRenderer.invoke(ipcContract.deleteAccount.channel, { id }),
  reorderAccounts: (orderedIds) =>
    ipcRenderer.invoke(ipcContract.reorderAccounts.channel, { orderedIds }),
  clearSession: (id) => ipcRenderer.invoke(ipcContract.clearSession.channel, { id }),
  getSettings: () => ipcRenderer.invoke(ipcContract.getSettings.channel, {}),
  updateSettings: (input) => ipcRenderer.invoke(ipcContract.updateSettings.channel, input),
  selectView: (accountId) => ipcRenderer.invoke(ipcContract.selectView.channel, { accountId }),
  setViewBounds: (bounds) => ipcRenderer.invoke(ipcContract.setViewBounds.channel, { bounds }),
  navigateView: (action) => ipcRenderer.invoke(ipcContract.navigateView.channel, { action }),
  zoomView: (action) => ipcRenderer.invoke(ipcContract.zoomView.channel, { action }),
  hibernateView: (accountId) =>
    ipcRenderer.invoke(ipcContract.hibernateView.channel, { accountId }),
  setOverlay: (open) => ipcRenderer.invoke(ipcContract.setOverlay.channel, { open }),
  getMonitors: () => ipcRenderer.invoke(ipcContract.getMonitors.channel, {}),
  getUsageHistory: (accountId, days = 30) =>
    ipcRenderer.invoke(ipcContract.getUsageHistory.channel, { accountId, days }),
  getNetworkStatus: () => ipcRenderer.invoke(ipcContract.getNetworkStatus.channel, {}),
  getUpdateState: () => ipcRenderer.invoke(ipcContract.getUpdateState.channel, {}),
  checkForUpdates: () => ipcRenderer.invoke(ipcContract.checkForUpdates.channel, {}),
  downloadUpdate: () => ipcRenderer.invoke(ipcContract.downloadUpdate.channel, {}),
  installUpdate: () => ipcRenderer.invoke(ipcContract.installUpdate.channel, {}),
  exportMetadata: () => ipcRenderer.invoke(ipcContract.exportMetadata.channel, {}),
  importMetadata: () => ipcRenderer.invoke(ipcContract.importMetadata.channel, {}),
  importLegacyAccounts: () => ipcRenderer.invoke(ipcContract.importLegacyAccounts.channel, {}),
  openLogsFolder: () => ipcRenderer.invoke(ipcContract.openLogsFolder.channel, {}),
  exportDiagnostics: () => ipcRenderer.invoke(ipcContract.exportDiagnostics.channel, {}),

  onAccountsChanged: (callback) =>
    subscribe(ipcEvents.accountsChanged.channel, ipcEvents.accountsChanged.payloadSchema, callback),
  onSettingsChanged: (callback) =>
    subscribe(ipcEvents.settingsChanged.channel, ipcEvents.settingsChanged.payloadSchema, callback),
  onViewStateChanged: (callback) =>
    subscribe(
      ipcEvents.viewStateChanged.channel,
      ipcEvents.viewStateChanged.payloadSchema,
      callback,
    ),
  onShortcutSwitchAccount: (callback) =>
    subscribe(
      ipcEvents.shortcutSwitchAccount.channel,
      ipcEvents.shortcutSwitchAccount.payloadSchema,
      callback,
    ),
  onDownloadCompleted: (callback) =>
    subscribe(
      ipcEvents.downloadCompleted.channel,
      ipcEvents.downloadCompleted.payloadSchema,
      callback,
    ),
  onMonitorChanged: (callback) =>
    subscribe(ipcEvents.monitorChanged.channel, ipcEvents.monitorChanged.payloadSchema, callback),
  onNetworkChanged: (callback) =>
    subscribe(ipcEvents.networkChanged.channel, ipcEvents.networkChanged.payloadSchema, callback),
  onUpdateChanged: (callback) =>
    subscribe(ipcEvents.updateChanged.channel, ipcEvents.updateChanged.payloadSchema, callback),
};

contextBridge.exposeInMainWorld('museDeck', api);
