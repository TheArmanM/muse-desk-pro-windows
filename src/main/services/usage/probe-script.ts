import {
  COMPOSER_SELECTORS,
  LOGIN_TEXT_PATTERNS,
  USAGE_PERCENT_PATTERNS,
  type ProbeResult,
} from './probe-config';

/**
 * Skrip probe yang dijalankan di isolated world view akun.
 *
 * Skrip hanya mengembalikan status dan angka. Teks halaman dibaca dan
 * dicocokkan di dalam halaman; teks itu sendiri tidak pernah keluar view.
 * Promise selesai saat mutasi DOM terdeteksi (dithrottle minimal 2 detik
 * antar laporan) atau setelah 30 detik, lalu main memasang probe lagi.
 * Dengan begitu tidak ada polling teks halaman.
 */
export function buildProbeScript(): string {
  const selectors = JSON.stringify(COMPOSER_SELECTORS);
  const loginPatterns = LOGIN_TEXT_PATTERNS.map((pattern) => pattern.toString()).join(',');
  const usagePatterns = USAGE_PERCENT_PATTERNS.map((pattern) => pattern.toString()).join(',');
  return `
(() => {
  const selectors = ${selectors};
  const loginPatterns = [${loginPatterns}];
  const usagePatterns = [${usagePatterns}];
  const snapshot = () => {
    const hasComposer = selectors.some((selector) => document.querySelector(selector));
    const text = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 20000);
    const loginState = hasComposer
      ? 'logged-in'
      : loginPatterns.some((pattern) => pattern.test(text))
        ? 'logged-out'
        : 'unknown';
    let usagePercent = null;
    for (const pattern of usagePatterns) {
      const match = pattern.exec(text);
      if (match && match[1]) {
        const value = Number(match[1].replace(',', '.'));
        if (Number.isFinite(value) && value >= 0 && value <= 100) {
          usagePercent = value;
          break;
        }
      }
    }
    return { loginState, usagePercent };
  };
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      resolve(snapshot());
    };
    let throttle = null;
    const observer = new MutationObserver(() => {
      if (throttle) return;
      throttle = setTimeout(finish, 2000);
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    setTimeout(finish, 30000);
    // Laporan pertama segera agar status awal tidak menunggu mutasi.
    setTimeout(() => {
      if (!throttle) finish();
    }, 500);
  });
})()
`;
}

/** Memvalidasi hasil probe dari halaman sebelum dipakai main. */
export function parseProbeResult(raw: unknown): ProbeResult | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const candidate = raw as { loginState?: unknown; usagePercent?: unknown };
  if (
    candidate.loginState !== 'logged-in' &&
    candidate.loginState !== 'logged-out' &&
    candidate.loginState !== 'unknown'
  ) {
    return null;
  }
  const usagePercent =
    typeof candidate.usagePercent === 'number' &&
    Number.isFinite(candidate.usagePercent) &&
    candidate.usagePercent >= 0 &&
    candidate.usagePercent <= 100
      ? candidate.usagePercent
      : null;
  return { loginState: candidate.loginState, usagePercent };
}
