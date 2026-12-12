/**
 * Options for a tab screen that has no button in the bar but must stay reachable by address and from links.
 * `href: null` is not used: expo-router marks such a route hidden and redirects away when it is focused.
 */
export function hiddenTabOptions(title?: string) {
  return {
    title,
    tabBarButton: () => null,
    tabBarItemStyle: { display: 'none' as const },
  };
}
