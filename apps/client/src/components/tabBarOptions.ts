import { type Colors, type as typeTokens } from '../theme/tokens';

/**
 * The tab bar of the firm and the portal: at the bottom on a phone, at the side on a desktop
 * browser. The active tab gets the brand wash as its background; left to the navigation library
 * it is its default blue (#007AFF) under indigo text, which cannot be read (WCAG 1.4.3).
 */
export function tabBarOptions(colors: Colors, wide: boolean, tabCount = 5, longestLabel = 0) {
  // a bottom bar gives each item 75 px (five) or 62 px (six) on a 375 px phone: a smaller label keeps a long word such as
  // "Съобщения" whole; the portal's phone bar has five items (MB13), its longest label 9 letters, which at 12 px in the
  // Calm professional system font (DM08) needs 66 px and was cut
  let bottomLabel: number = typeTokens.caption.fontSize;
  if (tabCount > 5 || longestLabel >= 9) bottomLabel = 11;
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
      : { fontSize: bottomLabel, marginStart: 0, marginEnd: 0, marginLeft: 0, marginRight: 0 },
    tabBarIcon: () => null,
    // the item of a bottom bar has 5 px of padding and the label a 12 px end margin in this label position, which cut "Входящи" to "Входя..."
    ...(wide
      ? {}
      : {
          tabBarIconStyle: { display: 'none' as const },
          tabBarItemStyle: { paddingHorizontal: 2 },
        }),
    // no icons: the label sits in the middle of the item (below-icon left an empty icon slot above it and pushed the label
    // to the bottom edge of the bar on every width)
    tabBarLabelPosition: 'beside-icon' as const,
  };
}
