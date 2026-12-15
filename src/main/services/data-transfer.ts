import { z } from 'zod';
import { ACCOUNT_ICONS, type AccountIcon } from '@shared/constants';
import {
  hexColorSchema,
  settingsSchema,
  type Account,
  type Settings,
  type UpdateState,
} from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

/**
 * Ekspor, impor, dan diagnostik metadata.
 *
 * Ekspor hanya memuat metadata akun (nama, peran, ikon, warna, grup,
 * urutan) dan setting. Cookie, sesi login, dan password tidak pernah
 * ikut, karena aplikasi memang tidak menyimpannya.
 */

export const METADATA_FORMAT = 'muse-deck-pro-metadata';
export const METADATA_VERSION = 1;

const exportedAccountSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().max(80),
  icon: z.enum(ACCOUNT_ICONS),
  color: hexColorSchema,
  groupName: z.string().trim().min(1).max(60).nullable(),
  sortOrder: z.number().int().nonnegative(),
});

export type ExportedAccount = z.infer<typeof exportedAccountSchema>;

export const metadataExportSchema = z.strictObject({
  format: z.literal(METADATA_FORMAT),
  version: z.literal(METADATA_VERSION),
  exportedAt: z.iso.datetime(),
  settings: settingsSchema,
  accounts: z.array(exportedAccountSchema).max(200),
});

export type MetadataExport = z.infer<typeof metadataExportSchema>;

export interface MetadataImport {
  /** Patch setting dari file; displayName tidak diimpor agar tidak menimpa nama lokal. */
  settingsPatch: Partial<Settings>;
  accounts: ExportedAccount[];
}

export function buildMetadataExport(
  accounts: readonly Account[],
  settings: Settings,
  now: Date = new Date(),
): MetadataExport {
  return {
    format: METADATA_FORMAT,
    version: METADATA_VERSION,
    exportedAt: now.toISOString(),
    settings: { ...settings },
    accounts: [...accounts]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((account) => ({
        name: account.name,
        role: account.role,
        icon: account.icon,
        color: account.color,
        groupName: account.groupName,
        sortOrder: account.sortOrder,
      })),
  };
}

/** Memvalidasi file ekspor Muse Deck Pro. Melempar Error bila tidak valid. */
export function parseMetadataImport(json: unknown): MetadataImport {
  const parsed = metadataExportSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error('File bukan ekspor metadata Muse Deck Pro versi 1 yang valid');
  }
  const { displayName: _displayName, ...settingsPatch } = parsed.data.settings;
  return {
    settingsPatch,
    accounts: [...parsed.data.accounts].sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

/**
 * Membaca accounts.json Muse Deck 1.x secara longgar: menerima array
 * langsung atau objek { accounts: [...] }. Hanya nama, peran, ikon,
 * warna, dan grup yang diambil; field lain (termasuk yang berbau sesi)
 * diabaikan. Entri rusak dilewati, ikon tak dikenal menjadi 'bot', dan
 * warna tidak valid menjadi warna bawaan.
 */
export function parseLegacyAccounts(json: unknown): ExportedAccount[] {
  const entries = Array.isArray(json)
    ? json
    : typeof json === 'object' && json !== null && 'accounts' in json
      ? (json as { accounts: unknown }).accounts
      : null;
  if (!Array.isArray(entries)) {
    throw new Error('File accounts.json tidak dikenali');
  }

  const accounts: ExportedAccount[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const name = typeof record['name'] === 'string' ? record['name'].trim() : '';
    if (!name || name.length > 80) {
      continue;
    }
    const roleRaw = typeof record['role'] === 'string' ? record['role'].trim() : '';
    const iconRaw = record['icon'];
    const icon: AccountIcon =
      typeof iconRaw === 'string' && (ACCOUNT_ICONS as readonly string[]).includes(iconRaw)
        ? (iconRaw as AccountIcon)
        : 'bot';
    const colorParsed = hexColorSchema.safeParse(record['color']);
    const groupRaw = record['groupName'] ?? record['group'];
    const groupName =
      typeof groupRaw === 'string' && groupRaw.trim() && groupRaw.trim().length <= 60
        ? groupRaw.trim()
        : null;
    accounts.push({
      name,
      role: roleRaw.slice(0, 80),
      icon,
      color: colorParsed.success ? colorParsed.data : '#7c5cff',
      groupName,
      sortOrder: accounts.length,
    });
  }
  return accounts;
}

export interface DiagnosticsInput {
  appVersion: string;
  platform: string;
  accountCount: number;
  settings: Settings;
  updateState?: UpdateState | null;
  now?: Date;
}

export interface Diagnostics {
  format: 'muse-deck-pro-diagnostics';
  version: 1;
  generatedAt: string;
  appVersion: string;
  platform: string;
  accountCount: number;
  settings: {
    theme: Settings['theme'];
    language: Settings['language'];
    updateChannel: Settings['updateChannel'];
    hibernateAfterMinutes: number | null;
    minimizeToTray: boolean;
    startWithWindows: boolean;
    publicIpLookupEnabled: boolean;
    notifyOnFinish: boolean;
  };
  update: {
    status: string;
    currentVersion: string;
    availableVersion: string | null;
    channel: string;
  } | null;
}

/**
 * Diagnostik yang aman dibagikan: hanya hitungan, versi, dan pilihan
 * setting non-pribadi. Tanpa nama akun, displayName, IP, atau URL.
 */
export function buildDiagnostics(input: DiagnosticsInput): Diagnostics {
  const { settings, updateState } = input;
  return {
    format: 'muse-deck-pro-diagnostics',
    version: 1,
    generatedAt: (input.now ?? new Date()).toISOString(),
    appVersion: input.appVersion,
    platform: input.platform,
    accountCount: input.accountCount,
    settings: {
      theme: settings.theme,
      language: settings.language,
      updateChannel: settings.updateChannel,
      hibernateAfterMinutes: settings.hibernateAfterMinutes,
      minimizeToTray: settings.minimizeToTray,
      startWithWindows: settings.startWithWindows,
      publicIpLookupEnabled: settings.publicIpLookupEnabled,
      notifyOnFinish: settings.notifyOnFinish,
    },
    update: updateState
      ? {
          status: updateState.status,
          currentVersion: updateState.currentVersion,
          availableVersion: updateState.availableVersion,
          channel: updateState.channel,
        }
      : null,
  };
}

/** Dialog file dan filesystem yang disuntikkan agar layanan teruji. */
export interface DataTransferDependencies {
  logger: Logger;
  showSaveDialog: (defaultFilename: string) => Promise<string | null>;
  showOpenDialog: () => Promise<string | null>;
  writeTextFile: (path: string, content: string) => Promise<void>;
  readTextFile: (path: string) => Promise<string>;
}

export class DataTransferService {
  constructor(private readonly deps: DataTransferDependencies) {}

  /** Mengekspor metadata ke file pilihan pengguna. Null bila dibatalkan. */
  async exportMetadata(accounts: readonly Account[], settings: Settings): Promise<string | null> {
    const path = await this.deps.showSaveDialog('muse-deck-pro-metadata.json');
    if (!path) {
      return null;
    }
    const payload = buildMetadataExport(accounts, settings);
    await this.deps.writeTextFile(path, `${JSON.stringify(payload, null, 2)}\n`);
    this.deps.logger.info('Metadata diekspor', { accountCount: accounts.length });
    return path;
  }

  /** Mengimpor metadata dari file pilihan pengguna. Null bila dibatalkan. */
  async importMetadata(): Promise<MetadataImport | null> {
    const path = await this.deps.showOpenDialog();
    if (!path) {
      return null;
    }
    const content = await this.deps.readTextFile(path);
    const result = parseMetadataImport(parseJson(content));
    this.deps.logger.info('Metadata diimpor', { accountCount: result.accounts.length });
    return result;
  }

  /** Mengimpor accounts.json Muse Deck 1.x. Null bila dibatalkan. */
  async importLegacyAccounts(): Promise<ExportedAccount[] | null> {
    const path = await this.deps.showOpenDialog();
    if (!path) {
      return null;
    }
    const content = await this.deps.readTextFile(path);
    const accounts = parseLegacyAccounts(parseJson(content));
    this.deps.logger.info('Akun legacy diimpor', { accountCount: accounts.length });
    return accounts;
  }

  /** Mengekspor diagnostik bersih ke file pilihan pengguna. */
  async exportDiagnostics(input: DiagnosticsInput): Promise<string | null> {
    const path = await this.deps.showSaveDialog('muse-deck-pro-diagnostics.json');
    if (!path) {
      return null;
    }
    const payload = buildDiagnostics(input);
    await this.deps.writeTextFile(path, `${JSON.stringify(payload, null, 2)}\n`);
    this.deps.logger.info('Diagnostik diekspor');
    return path;
  }
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new Error('File bukan JSON yang valid');
  }
}
