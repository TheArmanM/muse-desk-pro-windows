import { describe, expect, it } from 'vitest';
import { parseProbeSnapshot, PROBE_CONFIG_VERSION } from '@main/services/usage/probe-config';

describe('parseProbeSnapshot', () => {
  it('konfigurasi berversi', () => {
    expect(PROBE_CONFIG_VERSION).toBe(1);
  });

  it('composer ada berarti sudah login', () => {
    const result = parseProbeSnapshot({
      hasComposer: true,
      bodyTextSample: 'Halo, ada yang bisa dibantu?',
    });
    expect(result).toEqual({ loginState: 'logged-in', usagePercent: null });
  });

  it('tanpa composer dan ada teks masuk berarti belum login', () => {
    for (const text of ['Log in to continue', 'Masuk untuk melanjutkan', 'Sign in']) {
      expect(parseProbeSnapshot({ hasComposer: false, bodyTextSample: text }).loginState).toBe(
        'logged-out',
      );
    }
  });

  it('tanpa penanda apa pun berarti tidak diketahui', () => {
    expect(parseProbeSnapshot({ hasComposer: false, bodyTextSample: 'Memuat…' })).toEqual({
      loginState: 'unknown',
      usagePercent: null,
    });
  });

  it('persen pemakaian eksplisit terbaca', () => {
    expect(parseProbeSnapshot({ hasComposer: true, bodyTextSample: '85% used' }).usagePercent).toBe(
      85,
    );
    expect(
      parseProbeSnapshot({ hasComposer: true, bodyTextSample: '42,5% terpakai' }).usagePercent,
    ).toBe(42.5);
    expect(
      parseProbeSnapshot({ hasComposer: true, bodyTextSample: 'Usage: 63%' }).usagePercent,
    ).toBe(63);
    expect(
      parseProbeSnapshot({
        hasComposer: true,
        bodyTextSample: 'Pemakaian saat ini 12% digunakan',
      }).usagePercent,
    ).toBe(12);
  });

  it('persen lain tidak ditebak sebagai pemakaian', () => {
    expect(
      parseProbeSnapshot({
        hasComposer: true,
        bodyTextSample: 'Diskon 50% hari ini, baterai 80%',
      }).usagePercent,
    ).toBeNull();
    expect(
      parseProbeSnapshot({ hasComposer: true, bodyTextSample: '150% used' }).usagePercent,
    ).toBeNull();
  });
});
