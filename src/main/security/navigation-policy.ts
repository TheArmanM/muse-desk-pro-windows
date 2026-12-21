/**
 * Allowlist host yang boleh dimuat di dalam view akun.
 * Setiap entri harus punya alasan; jangan menambahkan domain spekulatif.
 * Domain SSO di bawah perlu diverifikasi ulang saat tes login nyata di
 * Windows, karena alur login Meta dapat berubah.
 */
export const ALLOWED_VIEW_HOSTS: readonly { host: string; reason: string }[] = [
  { host: 'muse.ai', reason: 'Aplikasi Muse itu sendiri' },
  { host: 'www.muse.ai', reason: 'Redirect kanonis aplikasi Muse' },
  { host: 'auth.muse.ai', reason: 'Domain autentikasi Muse (perlu diverifikasi)' },
  { host: 'meta.com', reason: 'Login akun Meta (perlu diverifikasi)' },
  { host: 'www.meta.com', reason: 'Login akun Meta (perlu diverifikasi)' },
  { host: 'accounts.meta.com', reason: 'Login akun Meta (perlu diverifikasi)' },
  { host: 'auth.meta.com', reason: 'Autentikasi Meta, dilaporkan dari tes login nyata' },
  { host: 'www.facebook.com', reason: 'Login lewat Facebook (perlu diverifikasi)' },
  { host: 'www.instagram.com', reason: 'Login lewat Instagram (perlu diverifikasi)' },
];

/**
 * Host iklan/pelacakan murni yang kadang dipanggil halaman Muse/Meta
 * (mis. piksel Floodlight DoubleClick). Host ini bukan bagian login dan
 * tidak pernah jadi tujuan navigasi pengguna, jadi diblokir diam-diam:
 * tanpa banner peringatan dan tanpa dibuka di browser sistem.
 */
const TRACKER_HOST_SUFFIXES: readonly string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'google-analytics.com',
  'connect.facebook.net',
  'bat.bing.com',
  'clarity.ms',
];

export function isKnownTrackerHost(hostname: string): boolean {
  return TRACKER_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
}

export type NavigationDecision =
  | { action: 'allow' }
  | { action: 'open-external'; url: string }
  | { action: 'deny' }
  | { action: 'deny-silent' };

/**
 * Memutuskan navigasi di dalam view akun.
 * - https ke host allowlist (atau host beranda fixture saat tes): izinkan.
 * - Host pelacak dikenal: tolak diam-diam, jangan ganggu pengguna.
 * - http/https ke host lain: buka di browser sistem, jangan muat di view.
 * - Skema lain (file, javascript, data, dan sebagainya): tolak.
 */
export function decideNavigation(rawUrl: string, homeUrl: string): NavigationDecision {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { action: 'deny' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { action: 'deny' };
  }

  let home: URL | null = null;
  try {
    home = new URL(homeUrl);
  } catch {
    home = null;
  }
  const isHomeHost = home !== null && parsed.host === home.host;
  const isLoopbackFixture =
    isHomeHost &&
    (parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1');

  if (isKnownTrackerHost(parsed.hostname)) {
    return { action: 'deny-silent' };
  }

  if (parsed.protocol === 'http:' && !isLoopbackFixture) {
    return { action: 'open-external', url: parsed.toString() };
  }

  const isAllowedHost =
    ALLOWED_VIEW_HOSTS.some((entry) => entry.host === parsed.hostname) ||
    parsed.hostname.endsWith('.muse.ai');
  if (isAllowedHost || isHomeHost) {
    return { action: 'allow' };
  }

  return { action: 'open-external', url: parsed.toString() };
}

/** Redirect tidak pernah dibuka eksternal; hanya allowlist yang diteruskan. */
export function isRedirectAllowed(rawUrl: string, homeUrl: string): boolean {
  return decideNavigation(rawUrl, homeUrl).action === 'allow';
}

export type WindowOpenDecision =
  | { action: 'allow-popup' }
  | { action: 'open-external'; url: string }
  | { action: 'deny' }
  | { action: 'deny-silent' };

/**
 * Keputusan window.open dari halaman Muse. Alur konektor/OAuth membuka
 * jendela popup dan menunggu hasilnya lewat opener, jadi popup https
 * harus benar-benar dibuka (dengan sesi akun yang sama dan preferensi
 * aman), bukan ditolak atau dialihkan ke browser sistem. Host pelacak
 * tetap diblokir diam-diam, http dibuka eksternal, skema lain ditolak.
 */
export function decideWindowOpen(rawUrl: string): WindowOpenDecision {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { action: 'deny' };
  }
  if (isKnownTrackerHost(parsed.hostname)) {
    return { action: 'deny-silent' };
  }
  if (parsed.protocol === 'https:') {
    return { action: 'allow-popup' };
  }
  if (parsed.protocol === 'http:') {
    return { action: 'open-external', url: parsed.toString() };
  }
  return { action: 'deny' };
}

/** Navigasi di dalam popup konektor: hanya https, pelacak ditolak. */
export function isPopupNavigationAllowed(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && !isKnownTrackerHost(parsed.hostname);
  } catch {
    return false;
  }
}
