import { APP_SCHEME } from '@shared/constants';

/**
 * Memeriksa bahwa frame pengirim IPC adalah renderer aplikasi sendiri:
 * app://renderer di produksi, atau origin dev server electron-vite saat dev.
 * View akun Muse tidak pernah boleh memanggil IPC aplikasi.
 */
export function isTrustedSenderUrl(
  senderUrl: string | null | undefined,
  devRendererUrl: string | null,
): boolean {
  if (!senderUrl) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(senderUrl);
  } catch {
    return false;
  }

  if (parsed.protocol === `${APP_SCHEME}:` && parsed.hostname === 'renderer') {
    return true;
  }

  if (devRendererUrl) {
    try {
      return parsed.origin === new URL(devRendererUrl).origin;
    } catch {
      return false;
    }
  }

  return false;
}
