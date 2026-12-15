import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Account } from '@shared/schemas';
import { noopLogger } from '@main/logging/logger';
import {
  buildDiagnostics,
  buildMetadataExport,
  DataTransferService,
  parseLegacyAccounts,
  parseMetadataImport,
} from '@main/services/data-transfer';

const account: Account = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Akun Kerja',
  role: 'Riset',
  icon: 'briefcase',
  color: '#22aa66',
  groupName: 'Kantor',
  sortOrder: 0,
  zoomFactor: 1.25,
  lastSelectedAt: '2026-12-15T00:00:00.000Z',
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};

const settings = { ...DEFAULT_SETTINGS, displayName: 'Nama Pribadi', theme: 'dark' as const };

describe('ekspor dan impor metadata', () => {
  it('round-trip tanpa cookie, sesi, atau id akun', () => {
    const exported = buildMetadataExport([account], settings, new Date('2026-12-15T01:00:00Z'));
    const json = JSON.stringify(exported);
    expect(json).not.toContain(account.id);
    expect(json.toLowerCase()).not.toContain('cookie');
    expect(json.toLowerCase()).not.toContain('password');

    const imported = parseMetadataImport(JSON.parse(json) as unknown);
    expect(imported.accounts).toEqual([
      {
        name: 'Akun Kerja',
        role: 'Riset',
        icon: 'briefcase',
        color: '#22aa66',
        groupName: 'Kantor',
        sortOrder: 0,
      },
    ]);
    expect(imported.settingsPatch.theme).toBe('dark');
    expect(imported.settingsPatch.displayName).toBeUndefined();
  });

  it('impor rusak ditolak', () => {
    expect(() => parseMetadataImport(null)).toThrow();
    expect(() => parseMetadataImport({ format: 'lain', version: 1 })).toThrow();
    const exported = buildMetadataExport([account], settings);
    const tampered = {
      ...exported,
      accounts: [{ ...exported.accounts[0], icon: 'roket', color: 'merah' }],
    };
    expect(() => parseMetadataImport(tampered)).toThrow();
  });
});

describe('impor legacy Muse Deck 1.x', () => {
  it('menerima array longgar dan hanya mengambil field aman', () => {
    const accounts = parseLegacyAccounts([
      {
        name: 'Lama',
        role: 'Umum',
        icon: 'tidak-dikenal',
        color: 'bukan-warna',
        group: 'Grup A',
        cookie: 'rahasia',
        session: 'rahasia',
      },
      { name: '' },
      'rusak',
      { name: 'Kedua', icon: 'sparkles', color: '#112233' },
    ]);
    expect(accounts).toEqual([
      {
        name: 'Lama',
        role: 'Umum',
        icon: 'bot',
        color: '#7c5cff',
        groupName: 'Grup A',
        sortOrder: 0,
      },
      {
        name: 'Kedua',
        role: '',
        icon: 'sparkles',
        color: '#112233',
        groupName: null,
        sortOrder: 1,
      },
    ]);
    expect(JSON.stringify(accounts)).not.toContain('rahasia');
  });

  it('menerima bentuk objek accounts dan menolak bentuk lain', () => {
    expect(parseLegacyAccounts({ accounts: [{ name: 'Satu' }] })).toHaveLength(1);
    expect(() => parseLegacyAccounts({ bukan: [] })).toThrow();
    expect(() => parseLegacyAccounts('teks')).toThrow();
  });
});

describe('diagnostik', () => {
  it('tidak memuat data pribadi', () => {
    const diagnostics = buildDiagnostics({
      appVersion: '0.1.0',
      platform: 'win32',
      accountCount: 3,
      settings,
      updateState: {
        status: 'idle',
        currentVersion: '0.1.0',
        availableVersion: null,
        releaseNotes: 'catatan',
        progressPercent: null,
        errorMessage: null,
        channel: 'stable',
      },
      now: new Date('2026-12-15T01:00:00Z'),
    });
    const json = JSON.stringify(diagnostics);
    expect(json).not.toContain('Nama Pribadi');
    expect(json).not.toContain('Akun Kerja');
    expect(diagnostics.accountCount).toBe(3);
    expect(diagnostics.settings.theme).toBe('dark');
    expect(diagnostics.update?.status).toBe('idle');
  });
});

describe('DataTransferService', () => {
  it('ekspor dan impor lewat dialog serta fs yang disuntikkan', async () => {
    const files = new Map<string, string>();
    const service = new DataTransferService({
      logger: noopLogger,
      showSaveDialog: vi.fn(async () => 'C:/tmp/metadata.json'),
      showOpenDialog: vi.fn(async () => 'C:/tmp/metadata.json'),
      writeTextFile: vi.fn(async (path, content) => {
        files.set(path, content);
      }),
      readTextFile: vi.fn(async (path) => files.get(path) ?? ''),
    });
    await expect(service.exportMetadata([account], settings)).resolves.toBe('C:/tmp/metadata.json');
    const imported = await service.importMetadata();
    expect(imported?.accounts[0]?.name).toBe('Akun Kerja');
  });

  it('dialog dibatalkan menghasilkan null', async () => {
    const service = new DataTransferService({
      logger: noopLogger,
      showSaveDialog: vi.fn(async () => null),
      showOpenDialog: vi.fn(async () => null),
      writeTextFile: vi.fn(async () => undefined),
      readTextFile: vi.fn(async () => ''),
    });
    await expect(service.exportMetadata([], settings)).resolves.toBeNull();
    await expect(service.importLegacyAccounts()).resolves.toBeNull();
  });
});
