import type { Settings } from '@shared/schemas';

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (component: number): number => {
    const srgb = component / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(hexToRgb(foreground));
  const second = relativeLuminance(hexToRgb(background));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const part = (component: number): string =>
    Math.round(Math.min(255, Math.max(0, component)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/**
 * Mengoreksi warna aksen pengguna sampai kontrasnya terhadap teks putih
 * memenuhi WCAG AA (4.5:1) dengan menggelapkannya bertahap.
 */
export function ensureAccentContrast(accent: string): string {
  let rgb = hexToRgb(accent);
  let corrected = accent.toLowerCase();
  for (let step = 0; step < 40 && contrastRatio('#ffffff', corrected) < 4.5; step += 1) {
    rgb = [rgb[0] * 0.92, rgb[1] * 0.92, rgb[2] * 0.92];
    corrected = rgbToHex(rgb);
  }
  return corrected;
}

export function applyTheme(settings: Settings): void {
  const root = document.documentElement;
  root.dataset['theme'] = settings.theme;
  root.style.setProperty('--color-accent', ensureAccentContrast(settings.accentColor));
}
