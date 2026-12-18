import { describe, expect, it } from 'vitest';
import { tabBarOptions } from '../src/components/tabBarOptions';
import { contrast, palette } from '../src/theme/tokens';

describe('tabBarOptions', () => {
  for (const scheme of ['light', 'dark'] as const) {
    it(`${scheme}: the active tab text can be read on the active tab background`, () => {
      const colors = palette[scheme];
      const options = tabBarOptions(colors, true);
      expect(options.tabBarActiveBackgroundColor).toBe(colors.brandTint);
      expect(
        contrast(options.tabBarActiveTintColor, options.tabBarActiveBackgroundColor),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(options.tabBarInactiveTintColor, options.tabBarStyle.backgroundColor),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('the bar is at the side from desktop width and at the bottom on a phone', () => {
    expect(tabBarOptions(palette.light, true).tabBarPosition).toBe('left');
    expect(tabBarOptions(palette.light, false).tabBarPosition).toBe('bottom');
  });

  it('puts the label in the middle of the item: there are no icons to stack it under (R05)', () => {
    expect(tabBarOptions(palette.light, false).tabBarLabelPosition).toBe('beside-icon');
    expect(tabBarOptions(palette.light, true).tabBarLabelPosition).toBe('beside-icon');
  });
});
