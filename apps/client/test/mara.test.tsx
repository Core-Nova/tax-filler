import { describe, expect, it } from 'vitest';
import { MaraAvatar } from '../src/features/guide/components/MaraAvatar';
import {
  AVATAR_COLORS,
  AVATAR_SIZES,
  type AvatarVariant,
  variantFor,
} from '../src/features/guide/model/mara';
import { contrast } from '../src/theme/tokens';
import { html } from './render';

describe('Mara avatar', () => {
  it('has the three sizes of the design language', () => {
    expect([...AVATAR_SIZES]).toEqual([28, 56, 96]);
  });

  for (const size of AVATAR_SIZES) {
    for (const variant of ['light', 'dark'] as AvatarVariant[]) {
      it(`renders an svg drawing at ${size} in the ${variant} variant`, () => {
        const out = html(<MaraAvatar size={size} variant={variant} />);
        expect(out).toContain('<svg');
        expect(out).toContain(`width="${size}"`);
        expect(out).toContain('viewBox="0 0 96 96"');
        expect(out).toContain(AVATAR_COLORS[variant].shirt);
        expect(out).not.toContain('<img');
      });
    }
  }

  it('is decorative unless a label is given', () => {
    expect(html(<MaraAvatar size={56} variant="light" />)).toContain('aria-hidden="true"');
    const labelled = html(<MaraAvatar size={56} variant="light" label="Мара" />);
    expect(labelled).toContain('aria-label="Мара"');
    expect(labelled).not.toContain('aria-hidden');
  });

  it('the dark variant differs from the light one and follows the system scheme', () => {
    expect(AVATAR_COLORS.dark.disc).not.toBe(AVATAR_COLORS.light.disc);
    expect(variantFor('dark')).toBe('dark');
    expect(variantFor('light')).toBe('light');
    expect(variantFor(null)).toBe('light');
  });

  it('the figure stands out from its disc in both variants', () => {
    for (const v of ['light', 'dark'] as AvatarVariant[]) {
      const c = AVATAR_COLORS[v];
      expect(contrast(c.shirt, c.disc), `${v} shirt on disc`).toBeGreaterThanOrEqual(3);
      expect(contrast(c.hair, c.disc), `${v} hair on disc`).toBeGreaterThanOrEqual(3);
    }
  });
});
