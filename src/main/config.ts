import { HOME_URL } from '@shared/constants';

/**
 * URL beranda efektif. Default selalu konstanta HOME_URL.
 * Override lewat environment hanya untuk tes e2e dengan server fixture lokal:
 * https diizinkan, http hanya untuk loopback.
 */
export function resolveHomeUrl(env: NodeJS.ProcessEnv): string {
  const override = env['MUSE_DECK_HOME_URL'];
  if (!override) {
    return HOME_URL;
  }
  let parsed: URL;
  try {
    parsed = new URL(override);
  } catch {
    throw new Error('MUSE_DECK_HOME_URL bukan URL yang valid');
  }
  const isLoopback =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopback)) {
    return parsed.toString();
  }
  throw new Error('MUSE_DECK_HOME_URL hanya boleh https, atau http untuk loopback (tes lokal)');
}
