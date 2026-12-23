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

  it('gives the label of a bottom bar the whole item (375 px phone: no icon slot, no start margin)', () => {
    const phone = tabBarOptions(palette.light, false);
    expect(phone.tabBarIconStyle).toEqual({ display: 'none' });
    expect(phone.tabBarLabelStyle.marginStart).toBe(0);
    expect(tabBarOptions(palette.light, true)).not.toHaveProperty('tabBarIconStyle');
  });

  it('a bottom bar has no side padding that cuts a label, and a six-item bar uses a smaller label', () => {
    const five = tabBarOptions(palette.light, false);
    const six = tabBarOptions(palette.light, false, 6);
    expect(five.tabBarLabelStyle.marginEnd).toBe(0);
    expect(five.tabBarItemStyle).toEqual({ paddingHorizontal: 2 });
    expect(six.tabBarLabelStyle.fontSize).toBeLessThan(five.tabBarLabelStyle.fontSize);
    expect(tabBarOptions(palette.light, true)).not.toHaveProperty('tabBarItemStyle');
  });

  it('a five-item bar with a nine-letter label uses an 11 px label (MB13, DM08: "Съобщения" in a 75 px item)', () => {
    const portal = tabBarOptions(palette.light, false, 5, 9);
    expect(portal.tabBarLabelStyle.fontSize).toBe(11);
    expect(tabBarOptions(palette.light, true, 5, 9).tabBarLabelStyle.fontSize).toBe(
      tabBarOptions(palette.light, true).tabBarLabelStyle.fontSize,
    );
  });
});
