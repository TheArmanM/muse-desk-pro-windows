import type { LoginState } from '@shared/schemas';

/**
 * Konfigurasi probe berversi. Bila struktur halaman Muse berubah, naikkan
 * versi dan sesuaikan selector/regex di sini saja; parser dan tes fixture
 * mengikuti file ini.
 */
export const PROBE_CONFIG_VERSION = 1;

/** Selector composer chat; keberadaannya adalah penanda sudah login. */
export const COMPOSER_SELECTORS: readonly string[] = [
  'textarea',
  '[contenteditable="true"]',
  '[role="textbox"]',
];

/** Pola teks tombol masuk pada halaman yang belum login. */
export const LOGIN_TEXT_PATTERNS: readonly RegExp[] = [/\b(log in|sign in|masuk|daftar)\b/i];

/**
 * Pola persen pemakaian yang eksplisit. Angka persen lain di halaman
 * (misalnya di dalam percakapan) tidak boleh ditebak sebagai pemakaian.
 */
export const USAGE_PERCENT_PATTERNS: readonly RegExp[] = [
  /(\d{1,3}(?:[.,]\d+)?)\s*%\s*(?:used|usage|terpakai|digunakan|dipakai)/i,
  /(?:usage|pemakaian|penggunaan)[^%\d]{0,24}(\d{1,3}(?:[.,]\d+)?)\s*%/i,
];

export interface ProbeSnapshotInput {
  /** True bila selector composer ditemukan di halaman. */
  hasComposer: boolean;
  /**
   * Sampel teks halaman untuk pencocokan pola. Hanya dipakai di dalam
   * fungsi ini; tidak pernah disimpan atau dikembalikan.
   */
  bodyTextSample: string;
}

export interface ProbeResult {
  loginState: LoginState;
  usagePercent: number | null;
}

/**
 * Mengubah snapshot probe menjadi status dan angka saja.
 * Tidak cocok dengan pola apa pun berarti "tidak diketahui", bukan tebakan.
 */
export function parseProbeSnapshot(input: ProbeSnapshotInput): ProbeResult {
  const loginState: LoginState = input.hasComposer
    ? 'logged-in'
    : LOGIN_TEXT_PATTERNS.some((pattern) => pattern.test(input.bodyTextSample))
      ? 'logged-out'
      : 'unknown';

  return {
    loginState,
    usagePercent: parseUsagePercent(input.bodyTextSample),
  };
}

function parseUsagePercent(text: string): number | null {
  for (const pattern of USAGE_PERCENT_PATTERNS) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      const value = Number(match[1].replace(',', '.'));
      if (Number.isFinite(value) && value >= 0 && value <= 100) {
        return value;
      }
    }
  }
  return null;
}
