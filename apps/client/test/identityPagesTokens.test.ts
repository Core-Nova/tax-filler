import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contrast, palette, radius, type } from '../src/theme/tokens';

/**
 * The server-rendered sign-in pages of identity-service (D20, T12) carry the client's tokens as CSS custom
 * properties. This keeps the two in step: a palette change here fails until identity.css follows.
 */
const css = readFileSync(
  fileURLToPath(
    new URL(
      '../../../services/identity-service/src/main/resources/assets/identity.css',
      import.meta.url,
    ),
  ),
  'utf8',
);

function block(startMarker: string): Record<string, string> {
  const start = css.indexOf(startMarker);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of css.slice(open, close).matchAll(/--([a-z-]+):\s*([^;]+);/g)) {
    out[m[1]!] = m[2]!.trim().toLowerCase();
  }
  return out;
}

const light = block(':root {');
const dark = block('@media (prefers-color-scheme: dark) {\n  :root');

const mapping = {
  ink: 'text',
  slate: 'textSecondary',
  brand: 'brand',
  'brand-pressed': 'brandPressed',
  'on-brand': 'onBrand',
  tint: 'brandTint',
  bg: 'background',
  surface: 'surface',
  border: 'border',
  outline: 'outline',
  error: 'error',
} as const;

describe('identity-service pages follow the client tokens', () => {
  for (const scheme of ['light', 'dark'] as const) {
    const vars = scheme === 'light' ? light : dark;
    it(`${scheme} colours equal the palette`, () => {
      for (const [cssName, token] of Object.entries(mapping)) {
        expect(vars[cssName], `--${cssName}`).toBe(palette[scheme][token].toLowerCase());
      }
    });

    it(`${scheme} text pairs reach WCAG AA`, () => {
      expect(contrast(vars['ink']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['ink']!, vars['bg']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['slate']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['brand']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['on-brand']!, vars['brand']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['on-brand']!, vars['brand-pressed']!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['outline']!, vars['surface']!)).toBeGreaterThanOrEqual(3);
    });
  }

  it('radius and type scale match', () => {
    expect(css).toContain(`border-radius: ${radius.card}px`);
    expect(css).toContain(`border-radius: ${radius.input}px`);
    expect(css).toContain(
      `font-size: ${type.question.fontSize}px;\n  line-height: ${type.question.lineHeight}px`,
    );
    expect(css).toContain(
      `font-size: ${type.body.fontSize}px;\n  line-height: ${type.body.lineHeight}px`,
    );
    expect(css).toContain(
      `font-size: ${type.label.fontSize}px;\n  line-height: ${type.label.lineHeight}px`,
    );
  });
});
