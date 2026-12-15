import { z } from 'zod';
import {
  accountSchema,
  accountsChangedSchema,
  bootstrapSchema,
  clearSessionInputSchema,
  createAccountInputSchema,
  deleteAccountInputSchema,
  downloadCompletedSchema,
  hibernateViewInputSchema,
  navigateViewInputSchema,
  overlayResultSchema,
  selectViewInputSchema,
  setOverlayInputSchema,
  setViewBoundsInputSchema,
  shortcutSwitchAccountSchema,
  viewStateChangedSchema,
  viewStateSchema,
  zoomViewInputSchema,
  accountMonitorSchema,
  metadataTransferResultSchema,
  monitorChangedSchema,
  networkChangedSchema,
  networkStatusSchema,
  updateChangedSchema,
  updateStateSchema,
  usageHistoryInputSchema,
  usageHistoryPointSchema,
  emptyInputSchema,
  reorderAccountsInputSchema,
  resultSchema,
  settingsChangedSchema,
  settingsSchema,
  updateAccountInputSchema,
  updateSettingsInputSchema,
  type Account,
  type Bootstrap,
  type Result,
  type Settings,
  type ViewBounds,
  type ViewState,
  type AccountMonitor,
  type MetadataTransferResult,
  type NetworkStatus,
  type UpdateState,
  type UsageHistoryPoint,
} from './schemas';

export interface IpcChannelContract<Input, Output> {
  readonly channel: string;
  readonly inputSchema: z.ZodType<Input>;
  readonly outputSchema: z.ZodType<Result<Output>>;
}

function defineChannel<Input, Output>(
  channel: string,
  inputSchema: z.ZodType<Input>,
  dataSchema: z.ZodType<Output>,
): IpcChannelContract<Input, Output> {
  return { channel, inputSchema, outputSchema: resultSchema(dataSchema) };
}

const deletedSchema = z.strictObject({ deletedId: z.uuid() });
const clearedSchema = z.strictObject({ clearedId: z.uuid() });

export const ipcContract = {
  getBootstrap: defineChannel<Record<string, never>, Bootstrap>(
    'app:get-bootstrap',
    emptyInputSchema,
    bootstrapSchema,
  ),
  listAccounts: defineChannel<Record<string, never>, Account[]>(
    'accounts:list',
    emptyInputSchema,
    z.array(accountSchema),
  ),
  createAccount: defineChannel('accounts:create', createAccountInputSchema, accountSchema),
  updateAccount: defineChannel('accounts:update', updateAccountInputSchema, accountSchema),
  deleteAccount: defineChannel('accounts:delete', deleteAccountInputSchema, deletedSchema),
  reorderAccounts: defineChannel(
    'accounts:reorder',
    reorderAccountsInputSchema,
    z.array(accountSchema),
  ),
  clearSession: defineChannel('sessions:clear', clearSessionInputSchema, clearedSchema),
  getSettings: defineChannel<Record<string, never>, Settings>(
    'settings:get',
    emptyInputSchema,
    settingsSchema,
  ),
  updateSettings: defineChannel('settings:update', updateSettingsInputSchema, settingsSchema),
  selectView: defineChannel('views:select', selectViewInputSchema, viewStateSchema.nullable()),
  setViewBounds: defineChannel(
    'views:set-bounds',
    setViewBoundsInputSchema,
    z.strictObject({ applied: z.boolean() }),
  ),
  navigateView: defineChannel(
    'views:navigate',
    navigateViewInputSchema,
    viewStateSchema.nullable(),
  ),
  zoomView: defineChannel('views:zoom', zoomViewInputSchema, viewStateSchema.nullable()),
  hibernateView: defineChannel('views:hibernate', hibernateViewInputSchema, viewStateSchema),
  setOverlay: defineChannel('views:set-overlay', setOverlayInputSchema, overlayResultSchema),
  getMonitors: defineChannel<Record<string, never>, AccountMonitor[]>(
    'monitor:list',
    emptyInputSchema,
    z.array(accountMonitorSchema),
  ),
  getUsageHistory: defineChannel(
    'monitor:usage-history',
    usageHistoryInputSchema,
    z.array(usageHistoryPointSchema),
  ),
  getNetworkStatus: defineChannel<Record<string, never>, NetworkStatus>(
    'network:status',
    emptyInputSchema,
    networkStatusSchema,
  ),
  getUpdateState: defineChannel<Record<string, never>, UpdateState>(
    'update:state',
    emptyInputSchema,
    updateStateSchema,
  ),
  checkForUpdates: defineChannel<Record<string, never>, UpdateState>(
    'update:check',
    emptyInputSchema,
    updateStateSchema,
  ),
  downloadUpdate: defineChannel<Record<string, never>, UpdateState>(
    'update:download',
    emptyInputSchema,
    updateStateSchema,
  ),
  installUpdate: defineChannel<Record<string, never>, UpdateState>(
    'update:install',
    emptyInputSchema,
    updateStateSchema,
  ),
  exportMetadata: defineChannel<Record<string, never>, MetadataTransferResult>(
    'data:export-metadata',
    emptyInputSchema,
    metadataTransferResultSchema,
  ),
  importMetadata: defineChannel<Record<string, never>, MetadataTransferResult>(
    'data:import-metadata',
    emptyInputSchema,
    metadataTransferResultSchema,
  ),
  importLegacyAccounts: defineChannel<Record<string, never>, MetadataTransferResult>(
    'data:import-legacy',
    emptyInputSchema,
    metadataTransferResultSchema,
  ),
  openLogsFolder: defineChannel<Record<string, never>, { opened: boolean }>(
    'data:open-logs',
    emptyInputSchema,
    z.strictObject({ opened: z.boolean() }),
  ),
  exportDiagnostics: defineChannel<Record<string, never>, MetadataTransferResult>(
    'data:export-diagnostics',
    emptyInputSchema,
    metadataTransferResultSchema,
  ),
} as const;

export type IpcContract = typeof ipcContract;
export type IpcChannelName = keyof IpcContract;

/** Event delta dari main ke renderer, per bagian state. */
export const ipcEvents = {
  accountsChanged: {
    channel: 'event:accounts-changed',
    payloadSchema: accountsChangedSchema,
  },
  settingsChanged: {
    channel: 'event:settings-changed',
    payloadSchema: settingsChangedSchema,
  },
  viewStateChanged: {
    channel: 'event:view-state-changed',
    payloadSchema: viewStateChangedSchema,
  },
  shortcutSwitchAccount: {
    channel: 'event:shortcut-switch-account',
    payloadSchema: shortcutSwitchAccountSchema,
  },
  downloadCompleted: {
    channel: 'event:download-completed',
    payloadSchema: downloadCompletedSchema,
  },
  monitorChanged: {
    channel: 'event:monitor-changed',
    payloadSchema: monitorChangedSchema,
  },
  networkChanged: {
    channel: 'event:network-changed',
    payloadSchema: networkChangedSchema,
  },
  updateChanged: {
    channel: 'event:update-changed',
    payloadSchema: updateChangedSchema,
  },
} as const;

export type AccountsChangedPayload = z.infer<typeof accountsChangedSchema>;
export type SettingsChangedPayload = z.infer<typeof settingsChangedSchema>;
export type ViewStateChangedPayload = z.infer<typeof viewStateChangedSchema>;
export type ShortcutSwitchAccountPayload = z.infer<typeof shortcutSwitchAccountSchema>;
export type DownloadCompletedPayload = z.infer<typeof downloadCompletedSchema>;
export type MonitorChangedPayload = z.infer<typeof monitorChangedSchema>;
export type NetworkChangedPayload = z.infer<typeof networkChangedSchema>;
export type UpdateChangedPayload = z.infer<typeof updateChangedSchema>;

/** API bertipe yang diekspos preload ke renderer. */
export interface MuseDeckApi {
  getBootstrap(): Promise<Result<Bootstrap>>;
  listAccounts(): Promise<Result<Account[]>>;
  createAccount(input: z.infer<typeof createAccountInputSchema>): Promise<Result<Account>>;
  updateAccount(input: z.infer<typeof updateAccountInputSchema>): Promise<Result<Account>>;
  deleteAccount(id: string): Promise<Result<{ deletedId: string }>>;
  reorderAccounts(orderedIds: string[]): Promise<Result<Account[]>>;
  clearSession(id: string): Promise<Result<{ clearedId: string }>>;
  getSettings(): Promise<Result<Settings>>;
  updateSettings(input: z.infer<typeof updateSettingsInputSchema>): Promise<Result<Settings>>;
  selectView(accountId: string | null): Promise<Result<ViewState | null>>;
  setViewBounds(bounds: ViewBounds): Promise<Result<{ applied: boolean }>>;
  navigateView(
    action: 'back' | 'forward' | 'reload' | 'home' | 'retry',
  ): Promise<Result<ViewState | null>>;
  zoomView(action: 'in' | 'out' | 'reset'): Promise<Result<ViewState | null>>;
  hibernateView(accountId: string): Promise<Result<ViewState>>;
  setOverlay(open: boolean): Promise<Result<{ snapshotDataUrl: string | null }>>;
  onAccountsChanged(callback: (payload: AccountsChangedPayload) => void): () => void;
  onSettingsChanged(callback: (payload: SettingsChangedPayload) => void): () => void;
  onViewStateChanged(callback: (payload: ViewStateChangedPayload) => void): () => void;
  onShortcutSwitchAccount(callback: (payload: ShortcutSwitchAccountPayload) => void): () => void;
  onDownloadCompleted(callback: (payload: DownloadCompletedPayload) => void): () => void;
  getMonitors(): Promise<Result<AccountMonitor[]>>;
  getUsageHistory(accountId: string, days?: number): Promise<Result<UsageHistoryPoint[]>>;
  getNetworkStatus(): Promise<Result<NetworkStatus>>;
  getUpdateState(): Promise<Result<UpdateState>>;
  checkForUpdates(): Promise<Result<UpdateState>>;
  downloadUpdate(): Promise<Result<UpdateState>>;
  installUpdate(): Promise<Result<UpdateState>>;
  exportMetadata(): Promise<Result<MetadataTransferResult>>;
  importMetadata(): Promise<Result<MetadataTransferResult>>;
  importLegacyAccounts(): Promise<Result<MetadataTransferResult>>;
  openLogsFolder(): Promise<Result<{ opened: boolean }>>;
  exportDiagnostics(): Promise<Result<MetadataTransferResult>>;
  onMonitorChanged(callback: (payload: MonitorChangedPayload) => void): () => void;
  onNetworkChanged(callback: (payload: NetworkChangedPayload) => void): () => void;
  onUpdateChanged(callback: (payload: UpdateChangedPayload) => void): () => void;
}
