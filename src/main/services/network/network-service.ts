import { networkInterfaces } from 'node:os';
import type { NetworkStatus } from '@shared/schemas';
import type { Logger } from '@main/logging/logger';

const VPN_NAME_PATTERN = /(tun|tap|wireguard|openvpn|tailscale|wintun|ppp|vpn)/i;
const REQUEST_TIMEOUT_MS = 5000;
const PUBLIC_IP_URL = 'https://api.ipify.org?format=json';

export function isVpnInterfaceName(name: string): boolean {
  return VPN_NAME_PATTERN.test(name);
}

/**
 * Memasker IP publik sebelum ditampilkan: IPv4 menjadi a.b.x.x dan
 * IPv6 menjadi dua grup pertama diikuti ::x. Bentuk tak dikenal
 * dikembalikan null agar tidak membocorkan alamat utuh.
 */
export function maskIp(ip: string): string | null {
  const trimmed = ip.trim();
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(trimmed);
  if (ipv4) {
    return `${ipv4[1]}.${ipv4[2]}.x.x`;
  }
  if (trimmed.includes(':')) {
    const groups = trimmed.split(':').filter((group) => group.length > 0);
    if (groups.length >= 2 && groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) {
      return `${groups[0]}:${groups[1]}::x`;
    }
  }
  return null;
}

export interface NetworkServiceDependencies {
  logger: Logger;
  homeUrl: string;
  isWindowVisible: () => boolean;
  publicIpLookupEnabled: () => boolean;
  fetchFn?: typeof fetch | undefined;
  now?: () => Date;
}

/**
 * Status jaringan lokal: antarmuka aktif, deteksi VPN dari nama
 * antarmuka, ping host Muse hanya saat jendela terlihat, dan lookup
 * IP publik opsional (default mati) yang selalu dimasker.
 * Semua kegagalan jaringan menghasilkan null, tidak pernah throw.
 */
export class NetworkService {
  private readonly fetchFn: typeof fetch;
  private readonly now: () => Date;

  constructor(private readonly deps: NetworkServiceDependencies) {
    this.fetchFn = deps.fetchFn ?? fetch;
    this.now = deps.now ?? (() => new Date());
  }

  async getStatus(): Promise<NetworkStatus> {
    const interfaces = listActiveInterfaces();
    const online = interfaces.length > 0;

    const [pingMs, publicIpMasked] = await Promise.all([
      online && this.deps.isWindowVisible() ? this.measurePing() : Promise.resolve(null),
      this.deps.publicIpLookupEnabled() ? this.lookupPublicIp() : Promise.resolve(null),
    ]);

    return {
      online,
      interfaces,
      vpnDetected: interfaces.some((entry) => entry.isVpnLike),
      pingMs,
      publicIpMasked,
      checkedAt: this.now().toISOString(),
    };
  }

  private async measurePing(): Promise<number | null> {
    const startedAt = Date.now();
    try {
      await this.fetchFn(this.deps.homeUrl, {
        method: 'HEAD',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return Math.max(0, Date.now() - startedAt);
    } catch (error) {
      this.deps.logger.debug('Ping host Muse gagal', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private async lookupPublicIp(): Promise<string | null> {
    try {
      const response = await this.fetchFn(PUBLIC_IP_URL, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        return null;
      }
      const body = (await response.json()) as { ip?: unknown };
      return typeof body.ip === 'string' ? maskIp(body.ip) : null;
    } catch (error) {
      this.deps.logger.debug('Lookup IP publik gagal', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}

function listActiveInterfaces(): NetworkStatus['interfaces'] {
  const result: NetworkStatus['interfaces'] = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.internal) {
        continue;
      }
      result.push({
        name,
        address: address.address,
        family: address.family === 'IPv6' ? 'IPv6' : 'IPv4',
        isVpnLike: isVpnInterfaceName(name),
      });
    }
  }
  return result;
}
