/** Satu-satunya definisi URL beranda Muse di seluruh aplikasi. */
export const HOME_URL = 'https://muse.ai';

/** Origin yang diizinkan untuk izin browser per akun. */
export const HOME_ORIGIN = new URL(HOME_URL).origin;

/** Skema kustom untuk renderer aplikasi (bukan file://). */
export const APP_SCHEME = 'app';
export const APP_ENTRY_URL = `${APP_SCHEME}://renderer/index.html`;

/** Nama ikon lucide yang boleh dipilih untuk akun. */
export const ACCOUNT_ICONS = [
  'bot',
  'sparkles',
  'briefcase',
  'code',
  'pen-line',
  'flask-conical',
  'graduation-cap',
  'heart',
  'rocket',
  'shield',
  'star',
  'user',
] as const;

export type AccountIcon = (typeof ACCOUNT_ICONS)[number];

export const DEFAULT_ACCENT_COLOR = '#7c5cff';
export const DEFAULT_ACCOUNT_COLOR = '#7c5cff';
