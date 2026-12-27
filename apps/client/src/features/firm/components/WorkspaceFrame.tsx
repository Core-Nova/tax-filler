import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ShortcutsDialog } from '../../../components/ShortcutsHost';
import { MainLandmark, SkipToMain } from '../../../components/SkipToMain';
import { useKeydown } from '../../../interview/keyboard';
import { FIRM_SHORTCUT_ROWS } from '../model/shortcuts';
import { useFirm } from '../hooks/FirmProvider';
import { useFirmShortcuts } from '../hooks/useFirmShortcuts';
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

/** Shortcut state of the frame: the counters that open the palette on Commands and focus the comments, and the help. */
function useFrameShortcuts(
  onNavigate: (href: string) => void,
  hasSheet: boolean,
  enabled: boolean,
) {
  const { me } = useFirm();
  const [newSignal, setNewSignal] = useState(0);
  const [commentSignal, setCommentSignal] = useState(0);
  const [help, setHelp] = useState(false);
  const closeHelp = useCallback(() => setHelp(false), []);
  const actions = {
    me,
    onNavigate,
    onNew: () => setNewSignal((n) => n + 1),
    onComment: () => hasSheet && setCommentSignal((n) => n + 1),
    onHelp: () => setHelp(true),
  };
  useFirmShortcuts(actions, enabled);
  useKeydown((e) => {
    if (help && e.key === 'Escape') closeHelp();
  }, help);
  return { newSignal, commentSignal, help, closeHelp };
}

/**
 * The frame of the firm workspace on a wide web page (AF44): the grouped sidebar, a top bar with the Updates opener and
 * the search entry point (Ctrl K), and the main area. A record (AF45) or the Updates (AF45) open in a right side sheet
 * over the main area. The search overlay and the sheets are siblings of `children`, so opening any never remounts the
 * list behind: scroll, focus and typed text stay. On a phone or a narrow window (`framed` false) the same tree is drawn
 * without the sidebar, the top bar and the sheets, so turning a tablet never remounts the screens inside.
 */
export function WorkspaceFrame({
  framed = true,
  banner = null,
  pathname,
  onNavigate,
  sheet = null,
  updatesTab = null,
  onCloseSheet = () => undefined,
  coveringFor = null,
  children,
}: {
  framed?: boolean;
  /** Drawn above the main area, under the search entry point (the running timer on a phone). */
  banner?: ReactNode;
  pathname: string;
  onNavigate: (href: string) => void;
  /** The record the address names (`?record=`): shown in the side sheet over the main area (AF45). */
  sheet?: SheetTarget | null;
  /** The tab of the Updates sheet the address names (`?updates=`), or null while it is closed (AF45). */
  updatesTab?: UpdateTab | null;
  onCloseSheet?: () => void;
  /** The colleague of the covering page shown (`/firm/covering?for=`): its sidebar row is marked current. */
  coveringFor?: string | null;
  children: ReactNode;
}) {
  const updates = useUpdates(framed);
  const [tab, setTab] = useUpdatesTab(updatesTab);
  const showUpdates = framed && !sheet && updatesTab !== null;
  const keys = useFrameShortcuts(onNavigate, sheet !== null, framed);
  return (
    <View style={{ flex: 1, flexDirection: 'row' }} testID={framed ? 'workspace-frame' : undefined}>
      <SkipToMain />
      {framed ? (
        <WorkspaceSidebar pathname={pathname} onNavigate={onNavigate} coveringFor={coveringFor} />
      ) : null}
      <SheetFrameContext.Provider value={framed}>
        <View style={{ flex: 1 }}>
          <SearchHost
            topBar={framed}
            commandsSignal={keys.newSignal}
            leading={
              framed ? (
                <UpdatesButton
                  unread={updates.unread}
                  open={showUpdates}
                  onPress={() => (showUpdates ? onCloseSheet() : onNavigate(updatesHref(pathname)))}
                />
              ) : null
            }
          >
            {banner}
            <MainLandmark>{children}</MainLandmark>
          </SearchHost>
          {framed && sheet ? (
            <RecordSheet target={sheet} onClose={onCloseSheet} commentSignal={keys.commentSignal} />
          ) : null}
          {showUpdates ? (
            <UpdatesSheet updates={updates} tab={tab} onTab={setTab} onClose={onCloseSheet} />
          ) : null}
        </View>
      </SheetFrameContext.Provider>
      {framed ? (
        <ShortcutsDialog visible={keys.help} onClose={keys.closeHelp} rows={FIRM_SHORTCUT_ROWS} />
      ) : null}
    </View>
  );
}
