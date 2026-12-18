import { describe, expect, it } from 'vitest';
import { contrast, named, palette } from '../src/theme/tokens';

const L = named.light;
const D = named.dark;

/** Pairs the design document requires, as [name, foreground, background, minimum ratio]. */
const REQUIRED: [string, string, string, number][] = [
  ['Ink on Paper', L.ink, L.paper, 4.5],
  ['Slate on White', L.slate, L.white, 4.5],
  ['White on Indigo', L.white, L.indigo, 4.5],
  ['Ink on Lilac wash', L.ink, L.lilacWash, 4.5],
  ['Indigo on Lilac wash', L.indigo, L.lilacWash, 4.5],
  ['Heather on White (outline)', L.heather, L.white, 3],
  ['Frost on Dusk', D.frost, D.dusk, 4.5],
  ['Haze on Dusk', D.haze, D.dusk, 4.5],
  ['Night on Periwinkle', D.night, D.periwinkle, 4.5],
  ['Dim heather on Dusk (outline)', D.dimHeather, D.dusk, 3],
  ['White on Plum (acting banner)', L.white, L.plum, 4.5],
  ['Night on Lavender (acting banner)', D.night, D.lavender, 4.5],
];

/** AF47: the primary button as the semantic tokens draw it, resting and pressed, and the brand text of the secondary button and links. */
const BUTTON_PAIRS = (['light', 'dark'] as const).flatMap((scheme) => {
  const c = palette[scheme];
  return [
    [`${scheme}: primary button text on brand`, c.onBrand, c.brand],
    [`${scheme}: primary button text on brand, pressed`, c.onBrand, c.brandPressed],
    [`${scheme}: secondary button and link text on surface`, c.brand, c.surface],
    [`${scheme}: secondary button and link text on background`, c.brand, c.background],
    [`${scheme}: secondary button text on brand tint, pressed`, c.brand, c.brandTint],
  ] as [string, string, string][];
});

describe('primary button contrast in both themes (AF47)', () => {
  for (const [name, fg, bg] of BUTTON_PAIRS) {
    it(`${name} is at least 4.5:1`, () => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('design document contrast pairs, recomputed from the tokens', () => {
  for (const [name, fg, bg, min] of REQUIRED) {
    it(`${name} is at least ${min}:1`, () => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(min);
    });
  }

  it('matches known WCAG values for the extremes', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  it('the semantic tokens point at the named palette', () => {
    expect(palette.light.brand).toBe(L.indigo);
    expect(palette.light.outline).toBe(L.heather);
    expect(palette.dark.brand).toBe(D.periwinkle);
    expect(palette.dark.onBrand).toBe(D.night);
    expect(palette.dark.surface).toBe(D.dusk);
  });
});
