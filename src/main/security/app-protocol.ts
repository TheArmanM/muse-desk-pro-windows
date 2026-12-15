import { extname, join, normalize, sep } from 'node:path';
import { APP_SCHEME } from '@shared/constants';

/**
 * CSP ketat untuk renderer: tanpa unsafe-inline untuk script.
 * Style inline diizinkan karena Radix/Tailwind menyuntikkan style atribut;
 * script tetap hanya dari 'self' (app://).
 */
export const RENDERER_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
].join('; ');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export function mimeTypeForPath(filePath: string): string {
  return MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Memetakan URL app://renderer/<path> ke file di folder renderer hasil build.
 * Mengembalikan null untuk skema/host lain dan upaya path traversal.
 * Rute tanpa ekstensi jatuh ke index.html (SPA fallback).
 */
export function resolveAppProtocolPath(rendererRoot: string, requestUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.hostname !== 'renderer') {
    return null;
  }
  // Tolak segmen titik/backslash ter-encode sebelum parser URL menormalkannya.
  if (/%2e|%5c/i.test(requestUrl)) {
    return null;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }

  const relativePath = normalize(pathname.replace(/^\/+/, ''));
  if (
    relativePath.startsWith('..') ||
    relativePath.includes(`${sep}..${sep}`) ||
    relativePath === ''
  ) {
    return null;
  }

  const candidate = join(rendererRoot, relativePath);
  const normalizedRoot = normalize(rendererRoot);
  if (candidate !== normalizedRoot && !candidate.startsWith(normalizedRoot + sep)) {
    return null;
  }

  if (!extname(candidate)) {
    return join(rendererRoot, 'index.html');
  }
  return candidate;
}
