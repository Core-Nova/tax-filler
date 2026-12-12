import type { Colors } from '../theme/tokens';

/**
 * The tab bar of the firm and the portal: at the bottom on a phone, at the side on a desktop
 * browser. The active tab gets the brand wash as its background; left to the navigation library
 * it is its default blue (#007AFF) under indigo text, which cannot be read (WCAG 1.4.3).
 */
export function tabBarOptions(colors: Colors, wide: boolean) {
  return {
    headerShown: false,
    tabBarPosition: wide ? ('left' as const) : ('bottom' as const),
    tabBarActiveTintColor: colors.brand,
    tabBarActiveBackgroundColor: colors.brandTint,
    tabBarInactiveTintColor: colors.textSecondary,
    tabBarStyle: { backgroundColor: colors.surface, borderColor: colors.border },
    tabBarLabelStyle: { fontSize: 13 },
    tabBarIcon: () => null,
  };
}
