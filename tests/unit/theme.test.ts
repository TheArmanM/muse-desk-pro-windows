import { describe, expect, it } from 'vitest';
import { contrastRatio, ensureAccentContrast } from '@renderer/app/theme';

describe('kontras aksen', () => {
  it('aksen terang digelapkan sampai WCAG AA terhadap putih', () => {
    const corrected = ensureAccentContrast('#ffd54f');
    expect(contrastRatio('#ffffff', corrected)).toBeGreaterThanOrEqual(4.5);
  });

  it('aksen yang sudah kontras tidak diubah', () => {
    expect(ensureAccentContrast('#3b2a8f')).toBe('#3b2a8f');
  });
});
