import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SearchHost } from './SearchHost';
import { WorkspaceSidebar } from './WorkspaceSidebar';

/**
 * The frame of the firm workspace on a wide web page (AF44): the grouped sidebar, a top bar with the search entry
 * point (Ctrl K) and the main area. The search overlay (and any later sheet or dialog) is a sibling of `children`
 * inside `SearchHost`, so opening it never remounts the list behind: scroll, focus and typed text stay.
 */
export function WorkspaceFrame({
  pathname,
  onNavigate,
  children,
}: {
  pathname: string;
  onNavigate: (href: string) => void;
  children: ReactNode;
}) {
  return (
    <View style={{ flex: 1, flexDirection: 'row' }} testID="workspace-frame">
      <WorkspaceSidebar pathname={pathname} onNavigate={onNavigate} />
      <View style={{ flex: 1 }}>
        <SearchHost topBar>{children}</SearchHost>
      </View>
    </View>
  );
}
