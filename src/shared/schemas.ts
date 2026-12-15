import { z } from 'zod';
import { ACCOUNT_ICONS } from './constants';

export const accountIdSchema = z.uuid();

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Warna harus berupa hex #rrggbb');

export const accountSchema = z.strictObject({
  id: accountIdSchema,
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().max(80),
  icon: z.enum(ACCOUNT_ICONS),
  color: hexColorSchema,
  groupName: z.string().trim().min(1).max(60).nullable(),
  sortOrder: z.number().int().nonnegative(),
  zoomFactor: z.number().min(0.25).max(5),
  lastSelectedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Account = z.infer<typeof accountSchema>;

export const createAccountInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().max(80).default(''),
  icon: z.enum(ACCOUNT_ICONS).default('bot'),
  color: hexColorSchema.default('#7c5cff'),
  groupName: z.string().trim().min(1).max(60).nullable().default(null),
});

export type CreateAccountInput = z.infer<typeof createAccountInputSchema>;

export const updateAccountInputSchema = z.strictObject({
  id: accountIdSchema,
  patch: z
    .strictObject({
      name: z.string().trim().min(1).max(80).optional(),
      role: z.string().trim().max(80).optional(),
      icon: z.enum(ACCOUNT_ICONS).optional(),
      color: hexColorSchema.optional(),
      groupName: z.string().trim().min(1).max(60).nullable().optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, {
      message: 'Patch tidak boleh kosong',
    }),
});

export type UpdateAccountInput = z.infer<typeof updateAccountInputSchema>;

export const deleteAccountInputSchema = z.strictObject({ id: accountIdSchema });
export const clearSessionInputSchema = z.strictObject({ id: accountIdSchema });

export const reorderAccountsInputSchema = z.strictObject({
  orderedIds: z.array(accountIdSchema).max(200),
});

export const settingsSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  accentColor: hexColorSchema,
  language: z.enum(['id', 'en']),
  hibernateAfterMinutes: z.number().int().min(1).max(240).nullable(),
  minimizeToTray: z.boolean(),
  startWithWindows: z.boolean(),
  updateChannel: z.enum(['stable', 'beta']),
  publicIpLookupEnabled: z.boolean(),
  switchAccountModifier: z.enum(['ctrl', 'alt']),
  commandPaletteShortcut: z.enum(['ctrl+k', 'ctrl+p']),
  notifyOnFinish: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  displayName: null,
  theme: 'system',
  accentColor: '#7c5cff',
  language: 'id',
  hibernateAfterMinutes: 15,
  minimizeToTray: false,
  startWithWindows: false,
  updateChannel: 'stable',
  publicIpLookupEnabled: false,
  switchAccountModifier: 'ctrl',
  commandPaletteShortcut: 'ctrl+k',
  notifyOnFinish: true,
};

export const updateSettingsInputSchema = z.strictObject({
  patch: settingsSchema.partial().refine((patch) => Object.keys(patch).length > 0, {
    message: 'Patch tidak boleh kosong',
  }),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsInputSchema>;

export const emptyInputSchema = z.strictObject({});

export const appErrorSchema = z.strictObject({
  code: z.enum(['VALIDATION', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'INTERNAL']),
  message: z.string().min(1),
});

export type AppError = z.infer<typeof appErrorSchema>;
export type AppErrorCode = AppError['code'];

export function resultSchema<T extends z.ZodType>(dataSchema: T) {
  return z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), data: dataSchema }),
    z.strictObject({ ok: z.literal(false), error: appErrorSchema }),
  ]);
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err<T = never>(code: AppErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

export const accountsChangedSchema = z.strictObject({
  accounts: z.array(accountSchema),
});

export const settingsChangedSchema = z.strictObject({
  settings: settingsSchema,
});

export const viewBoundsSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().nonnegative().max(10000),
  height: z.number().int().nonnegative().max(10000),
});

export type ViewBounds = z.infer<typeof viewBoundsSchema>;

export const viewStatusSchema = z.enum([
  'not-created',
  'loading',
  'idle',
  'working',
  'offline',
  'error',
  'hibernated',
]);

export type ViewStatus = z.infer<typeof viewStatusSchema>;

/**
 * State view yang aman dikirim ke renderer: hanya status dan kemampuan
 * navigasi. URL lengkap dan judul halaman tidak pernah keluar dari main,
 * karena keduanya dapat memuat isi percakapan.
 */
export const viewStateSchema = z.strictObject({
  accountId: accountIdSchema,
  status: viewStatusSchema,
  isActive: z.boolean(),
  canGoBack: z.boolean(),
  canGoForward: z.boolean(),
  zoomFactor: z.number().min(0.25).max(5),
  host: z.string().nullable(),
  certificateWarning: z.boolean(),
  blockedHost: z.string().nullable(),
});

export type ViewState = z.infer<typeof viewStateSchema>;

export const selectViewInputSchema = z.strictObject({
  accountId: accountIdSchema.nullable(),
});

export const setViewBoundsInputSchema = z.strictObject({
  bounds: viewBoundsSchema,
});

export const navigateViewInputSchema = z.strictObject({
  action: z.enum(['back', 'forward', 'reload', 'home', 'retry']),
});

export const zoomViewInputSchema = z.strictObject({
  action: z.enum(['in', 'out', 'reset']),
});

export const hibernateViewInputSchema = z.strictObject({
  accountId: accountIdSchema,
});

export const setOverlayInputSchema = z.strictObject({
  open: z.boolean(),
});

export const overlayResultSchema = z.strictObject({
  snapshotDataUrl: z.string().nullable(),
});

export const viewStateChangedSchema = z.strictObject({
  viewState: viewStateSchema,
});

export const shortcutSwitchAccountSchema = z.strictObject({
  index: z.number().int().min(0).max(8),
});

export const downloadCompletedSchema = z.strictObject({
  filename: z.string().min(1),
  success: z.boolean(),
});

export const bootstrapSchema = z.strictObject({
  appVersion: z.string().min(1),
  accounts: z.array(accountSchema),
  settings: settingsSchema,
  databaseRecovered: z.boolean(),
  viewStates: z.array(viewStateSchema),
});

export type Bootstrap = z.infer<typeof bootstrapSchema>;

// ---- Monitor, jaringan, update, ekspor/impor (Fase 4-5) ----

export const loginStateSchema = z.enum(['unknown', 'logged-in', 'logged-out']);
export type LoginState = z.infer<typeof loginStateSchema>;

export const accountMonitorSchema = z.strictObject({
  accountId: accountIdSchema,
  loginState: loginStateSchema,
  /** Persen pemakaian 0-100 bila terbaca; null berarti tidak diketahui. */
  usagePercent: z.number().min(0).max(100).nullable(),
  usageSource: z.enum(['read', 'estimate']).nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type AccountMonitor = z.infer<typeof accountMonitorSchema>;

export const monitorChangedSchema = z.strictObject({
  monitor: accountMonitorSchema,
});

export const usageHistoryPointSchema = z.strictObject({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  averagePercent: z.number().min(0).max(100).nullable(),
  maxPercent: z.number().min(0).max(100).nullable(),
  samples: z.number().int().nonnegative(),
});
export type UsageHistoryPoint = z.infer<typeof usageHistoryPointSchema>;

export const usageHistoryInputSchema = z.strictObject({
  accountId: accountIdSchema,
  days: z.number().int().min(1).max(90).default(30),
});

export const networkStatusSchema = z.strictObject({
  online: z.boolean(),
  interfaces: z.array(
    z.strictObject({
      name: z.string().min(1),
      address: z.string().min(1),
      family: z.enum(['IPv4', 'IPv6']),
      isVpnLike: z.boolean(),
    }),
  ),
  vpnDetected: z.boolean(),
  pingMs: z.number().nonnegative().nullable(),
  /** IP publik yang sudah dimasker; null bila lookup mati atau gagal. */
  publicIpMasked: z.string().nullable(),
  checkedAt: z.iso.datetime(),
});
export type NetworkStatus = z.infer<typeof networkStatusSchema>;

export const networkChangedSchema = z.strictObject({
  network: networkStatusSchema,
});

export const updateStateSchema = z.strictObject({
  status: z.enum([
    'idle',
    'checking',
    'available',
    'downloading',
    'downloaded',
    'not-available',
    'error',
    'disabled',
  ]),
  currentVersion: z.string().min(1),
  availableVersion: z.string().nullable(),
  releaseNotes: z.string().nullable(),
  progressPercent: z.number().min(0).max(100).nullable(),
  errorMessage: z.string().nullable(),
  channel: z.enum(['stable', 'beta']),
});
export type UpdateState = z.infer<typeof updateStateSchema>;

export const updateChangedSchema = z.strictObject({
  update: updateStateSchema,
});

export const metadataTransferResultSchema = z.strictObject({
  cancelled: z.boolean(),
  accountsAffected: z.number().int().nonnegative(),
  message: z.string().nullable(),
});
export type MetadataTransferResult = z.infer<typeof metadataTransferResultSchema>;
