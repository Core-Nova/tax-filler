import { type Colors, type as typeTokens } from '../theme/tokens';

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
    // on the bottom bar the label gets the whole item: the icon slot (nothing is drawn in it) and the label's start margin
    // took about 40 px of a 75 px item on a 375 px phone and cut "Днес" to "Д..."
    tabBarLabelStyle: wide
      ? { fontSize: typeTokens.caption.fontSize }
      : { fontSize: typeTokens.caption.fontSize, marginStart: 0 },
    tabBarIcon: () => null,
    ...(wide ? {} : { tabBarIconStyle: { display: 'none' as const } }),
    // no icons: the label sits in the middle of the item (below-icon left an empty icon slot above it and pushed the label
    // to the bottom edge of the bar on every width)
    tabBarLabelPosition: 'beside-icon' as const,
  };
}
