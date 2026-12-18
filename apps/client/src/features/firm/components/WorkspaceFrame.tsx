import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SheetFrameContext } from '../hooks/useOpenRecord';
import type { SheetTarget } from '../model/recordSheet';
import { RecordSheet } from './RecordSheet';
import { SearchHost } from './SearchHost';
import { WorkspaceSidebar } from './WorkspaceSidebar';

/**
 * The frame of the firm workspace on a wide web page (AF44): the grouped sidebar, a top bar with the search entry
 * point (Ctrl K) and the main area; a record opens in a right side sheet over the main area (AF45). The search overlay (and any later sheet or dialog) is a sibling of `children`
 * inside `SearchHost`, so opening it never remounts the list behind: scroll, focus and typed text stay.
 */
export function WorkspaceFrame({
  pathname,
  onNavigate,
  sheet = null,
  onCloseSheet = () => undefined,
  children,
}: {
  pathname: string;
  onNavigate: (href: string) => void;
  /** The record the address names (`?record=`): shown in the side sheet over the main area (AF45). */
  sheet?: SheetTarget | null;
  onCloseSheet?: () => void;
  children: ReactNode;
}) {
  return (
    <View style={{ flex: 1, flexDirection: 'row' }} testID="workspace-frame">
      <WorkspaceSidebar pathname={pathname} onNavigate={onNavigate} />
      <SheetFrameContext.Provider value>
        <View style={{ flex: 1 }}>
          <SearchHost topBar>{children}</SearchHost>
          {sheet ? <RecordSheet target={sheet} onClose={onCloseSheet} /> : null}
        </View>
      </SheetFrameContext.Provider>
    </View>
  );
}
