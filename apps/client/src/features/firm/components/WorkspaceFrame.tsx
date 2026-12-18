import { type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SheetFrameContext } from '../hooks/useOpenRecord';
import { useUpdates } from '../hooks/useUpdates';
import type { SheetTarget } from '../model/recordSheet';
import { type UpdateTab, updatesHref } from '../model/updates';
import { RecordSheet } from './RecordSheet';
import { SearchHost } from './SearchHost';
import { UpdatesButton } from './UpdatesButton';
import { UpdatesSheet } from './UpdatesSheet';
import { WorkspaceSidebar } from './WorkspaceSidebar';

/** The Updates sheet's tab: the address names the first one, the person's own choice after that. */
function useUpdatesTab(named: UpdateTab | null) {
  const [tab, setTab] = useState<UpdateTab>(named ?? 'all');
  useEffect(() => {
    if (named) setTab(named);
  }, [named]);
  return [tab, setTab] as const;
}

/**
 * The frame of the firm workspace on a wide web page (AF44): the grouped sidebar, a top bar with the Updates opener and
 * the search entry point (Ctrl K), and the main area. A record (AF45) or the Updates (AF45) open in a right side sheet
 * over the main area. The search overlay and the sheets are siblings of `children`, so opening any never remounts the
 * list behind: scroll, focus and typed text stay.
 */
export function WorkspaceFrame({
  pathname,
  onNavigate,
  sheet = null,
  updatesTab = null,
  onCloseSheet = () => undefined,
  children,
}: {
  pathname: string;
  onNavigate: (href: string) => void;
  /** The record the address names (`?record=`): shown in the side sheet over the main area (AF45). */
  sheet?: SheetTarget | null;
  /** The tab of the Updates sheet the address names (`?updates=`), or null while it is closed (AF45). */
  updatesTab?: UpdateTab | null;
  onCloseSheet?: () => void;
  children: ReactNode;
}) {
  const updates = useUpdates();
  const [tab, setTab] = useUpdatesTab(updatesTab);
  const showUpdates = !sheet && updatesTab !== null;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }} testID="workspace-frame">
      <WorkspaceSidebar pathname={pathname} onNavigate={onNavigate} />
      <SheetFrameContext.Provider value>
        <View style={{ flex: 1 }}>
          <SearchHost
            topBar
            leading={
              <UpdatesButton
                unread={updates.unread}
                open={showUpdates}
                onPress={() => (showUpdates ? onCloseSheet() : onNavigate(updatesHref(pathname)))}
              />
            }
          >
            {children}
          </SearchHost>
          {sheet ? <RecordSheet target={sheet} onClose={onCloseSheet} /> : null}
          {showUpdates ? (
            <UpdatesSheet updates={updates} tab={tab} onTab={setTab} onClose={onCloseSheet} />
          ) : null}
        </View>
      </SheetFrameContext.Provider>
    </View>
  );
}
