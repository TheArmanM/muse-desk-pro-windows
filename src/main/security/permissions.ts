/**
 * Izin browser yang diizinkan hanya untuk origin Muse.
 * Media (kamera/mikrofon) tidak termasuk: izin media selalu meminta
 * konfirmasi pengguna per akun lewat SessionService.
 */
const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'clipboard-sanitized-write',
  'notifications',
]);

export function isAllowedOrigin(requestingOrigin: string | null, allowedOrigin: string): boolean {
  return requestingOrigin !== null && requestingOrigin === allowedOrigin;
}

export function isPermissionAllowed(
  permission: string,
  requestingOrigin: string | null,
  allowedOrigin: string,
): boolean {
  if (!isAllowedOrigin(requestingOrigin, allowedOrigin)) {
    return false;
  }
  return ALLOWED_PERMISSIONS.has(permission);
}
