import { describe, expect, it } from 'vitest';
import { type Colors, contrast, palette } from '../src/theme/tokens';

type Key = keyof Colors;
/** Text pairs (4.5:1), large-text pairs (3:1) and UI parts (3:1) the screens actually combine, per scheme. */
const TEXT: [Key, Key][] = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'brandTint'],
  ['text', 'goodNewsTint'],
  ['textSecondary', 'background'],
  ['textSecondary', 'surface'],
  ['textSecondary', 'brandTint'],
  ['brand', 'background'],
  ['brand', 'surface'],
  ['brand', 'brandTint'],
  ['brandPressed', 'surface'],
  ['onBrand', 'brand'],
  ['onBrand', 'brandPressed'],
  ['onActing', 'acting'],
  ['success', 'background'],
  ['success', 'surface'],
  ['warning', 'background'],
  ['warning', 'surface'],
  ['error', 'background'],
  ['error', 'surface'],
  ['error', 'brandTint'],
  ['warning', 'goodNewsTint'],
  ['success', 'goodNewsTint'],
];
const UI: [Key, Key][] = [
  ['outline', 'background'],
  ['outline', 'surface'],
  ['brand', 'background'],
  ['brand', 'surface'],
  ['error', 'surface'],
];

describe.each(['light', 'dark'] as const)('%s palette contrast (WCAG AA)', (scheme) => {
  const c = palette[scheme];
  it.each(TEXT)('text %s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(UI)('UI part %s on %s is at least 3:1', (fg, bg) => {
    expect(contrast(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });
  it('the divider colour stays visible against both backgrounds (decorative, 1.15:1)', () => {
    expect(contrast(c.border, c.background)).toBeGreaterThanOrEqual(1.15);
    expect(contrast(c.border, c.surface)).toBeGreaterThanOrEqual(1.15);
  });
});

describe('both palettes define the same tokens', () => {
  it('has identical keys', () => {
    expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
  });
});
