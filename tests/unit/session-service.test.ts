import { describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import {
  partitionNameForAccount,
  SessionService,
  type PartitionSession,
} from '@main/services/session-service';

const ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';

function fakeSession(): PartitionSession & {
  requestHandler: Parameters<PartitionSession['setPermissionRequestHandler']>[0];
  checkHandler: Parameters<PartitionSession['setPermissionCheckHandler']>[0];
} {
  const session = {
    on: vi.fn(),
    clearStorageData: vi.fn(async () => undefined),
    clearCache: vi.fn(async () => undefined),
    requestHandler: null as Parameters<PartitionSession['setPermissionRequestHandler']>[0],
    checkHandler: null as Parameters<PartitionSession['setPermissionCheckHandler']>[0],
    setPermissionRequestHandler(
      handler: Parameters<PartitionSession['setPermissionRequestHandler']>[0],
    ) {
      session.requestHandler = handler;
    },
    setPermissionCheckHandler(
      handler: Parameters<PartitionSession['setPermissionCheckHandler']>[0],
    ) {
      session.checkHandler = handler;
    },
  };
  return session;
}

describe('SessionService', () => {
  it('nama partisi persisten per akun dan menolak ID bukan UUID', () => {
    expect(partitionNameForAccount(ACCOUNT_ID)).toBe(`persist:acc-${ACCOUNT_ID}`);
    expect(() => partitionNameForAccount('../../etc')).toThrow();
  });

  it('membersihkan cookie dan storage hanya partisi akun itu', async () => {
    const session = fakeSession();
    const factory = vi.fn(() => session);
    const service = new SessionService(factory, noopLogger);

    await service.clearSession(ACCOUNT_ID);

    expect(factory).toHaveBeenCalledWith(`persist:acc-${ACCOUNT_ID}`);
    expect(session.clearStorageData).toHaveBeenCalledOnce();
    expect(session.clearCache).toHaveBeenCalledOnce();
  });

  it('izin hanya untuk origin Muse dan izin yang diperlukan', () => {
    const session = fakeSession();
    const service = new SessionService(() => session, noopLogger);
    service.getSession(ACCOUNT_ID);

    const check = session.checkHandler!;
    expect(check(null, 'notifications', 'https://muse.ai')).toBe(true);
    expect(check(null, 'clipboard-sanitized-write', 'https://muse.ai')).toBe(true);
    expect(check(null, 'media', 'https://muse.ai')).toBe(false);
    expect(check(null, 'notifications', 'https://contoh.invalid')).toBe(false);

    const request = session.requestHandler!;
    const callback = vi.fn();
    request(null, 'notifications', callback, {
      requestingUrl: 'https://muse.ai/chat',
    });
    expect(callback).toHaveBeenCalledWith(true);
  });

  it('izin media meminta konfirmasi per akun dan mengingat keputusan', async () => {
    const session = fakeSession();
    const confirmMedia = vi.fn(async () => true);
    const onPartitionReady = vi.fn();
    const service = new SessionService(() => session, noopLogger, undefined, {
      confirmMedia,
      onPartitionReady,
    });
    service.getSession(ACCOUNT_ID);
    expect(onPartitionReady).toHaveBeenCalledOnce();

    const request = session.requestHandler!;
    const callback = vi.fn();
    request(null, 'media', callback, { requestingUrl: 'https://muse.ai/chat' });
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(true));
    expect(confirmMedia).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(session.checkHandler!(null, 'media', 'https://muse.ai')).toBe(true);

    const secondCallback = vi.fn();
    request(null, 'media', secondCallback, {
      requestingUrl: 'https://muse.ai/chat',
    });
    await vi.waitFor(() => expect(secondCallback).toHaveBeenCalledWith(true));
    expect(confirmMedia).toHaveBeenCalledOnce();
  });

  it('izin media dari origin lain ditolak tanpa konfirmasi', async () => {
    const session = fakeSession();
    const confirmMedia = vi.fn(async () => true);
    const service = new SessionService(() => session, noopLogger, undefined, {
      confirmMedia,
    });
    service.getSession(ACCOUNT_ID);
    const callback = vi.fn();
    session.requestHandler!(null, 'media', callback, {
      requestingUrl: 'https://contoh.invalid/',
    });
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(false));
    expect(confirmMedia).not.toHaveBeenCalled();
  });
});
