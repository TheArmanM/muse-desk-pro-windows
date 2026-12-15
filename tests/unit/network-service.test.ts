import { describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import { isVpnInterfaceName, maskIp, NetworkService } from '@main/services/network/network-service';

function serviceWith(overrides: {
  visible?: boolean;
  lookup?: boolean;
  fetchFn?: typeof fetch;
}): NetworkService {
  return new NetworkService({
    logger: noopLogger,
    homeUrl: 'https://muse.ai',
    isWindowVisible: () => overrides.visible ?? true,
    publicIpLookupEnabled: () => overrides.lookup ?? false,
    fetchFn: overrides.fetchFn,
    now: () => new Date('2026-12-15T00:00:00.000Z'),
  });
}

describe('maskIp', () => {
  it('memasker IPv4 dan IPv6', () => {
    expect(maskIp('203.0.113.42')).toBe('203.0.x.x');
    expect(maskIp('2001:db8:85a3::8a2e:370:7334')).toBe('2001:db8::x');
    expect(maskIp('bukan ip')).toBeNull();
    expect(maskIp('')).toBeNull();
  });
});

describe('isVpnInterfaceName', () => {
  it('mengenali nama antarmuka VPN', () => {
    for (const name of ['tun0', 'WireGuard Tunnel', 'Tailscale', 'wintun', 'ppp0', 'OpenVPN']) {
      expect(isVpnInterfaceName(name)).toBe(true);
    }
    for (const name of ['Wi-Fi', 'Ethernet', 'en0']) {
      expect(isVpnInterfaceName(name)).toBe(false);
    }
  });
});

describe('NetworkService', () => {
  it('ping dilewati saat jendela tersembunyi', async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 200 }));
    const status = await serviceWith({
      visible: false,
      fetchFn: fetchFn as unknown as typeof fetch,
    }).getStatus();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(status.pingMs).toBeNull();
    expect(status.checkedAt).toBe('2026-12-15T00:00:00.000Z');
  });

  it('lookup IP publik mati secara default', async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 200 }));
    const status = await serviceWith({
      visible: false,
      lookup: false,
      fetchFn: fetchFn as unknown as typeof fetch,
    }).getStatus();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(status.publicIpMasked).toBeNull();
  });

  it('lookup IP publik aktif menghasilkan IP termasker', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.includes('ipify')
        ? Response.json({ ip: '198.51.100.7' })
        : new Response(null, { status: 200 }),
    );
    const status = await serviceWith({
      visible: false,
      lookup: true,
      fetchFn: fetchFn as unknown as typeof fetch,
    }).getStatus();
    expect(status.publicIpMasked).toBe('198.51.x.x');
  });

  it('kegagalan jaringan menghasilkan null, bukan throw', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('jaringan putus');
    });
    const status = await serviceWith({
      visible: true,
      lookup: true,
      fetchFn: fetchFn as unknown as typeof fetch,
    }).getStatus();
    expect(status.pingMs).toBeNull();
    expect(status.publicIpMasked).toBeNull();
  });
});
