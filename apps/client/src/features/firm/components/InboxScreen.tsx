import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { useInbox } from '../hooks/useInbox';
import { useInboxSettings } from '../hooks/useInboxTools';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useNarrow } from '../hooks/useNarrow';
import { useClientName, useThreadFocus } from '../hooks/useThreadFocus';
import type { InboxFocus } from '../model/inbox';
import type { TriageList } from '../model/triage';
import { FirmFrame, LoadGate } from './FirmParts';
import { InboxFilters } from './InboxFilters';
import { InboxThreadPane } from './InboxThreadPane';
import { InboxView } from './InboxView';
import { useOpenRecord } from '../hooks/useOpenRecord';

const PANE_WIDTH = 380;

interface InboxScreenProps {
  /** `?client=`: only this client group's mail (the BFF asks the service for it). */
  clientId?: string;
  /** `?thread=`: this conversation opened beside the list (wide) or instead of it (phone). */
  threadId?: string;
  /** Changes the address: the screen asks for a new focus, the route writes it. */
  onFocus?: (focus: InboxFocus) => void;
}

/** The Inbox tab: the triage list with Assign to me, Snooze and Done as buttons, a client filter and a thread opened by link. */
export function InboxScreen({ clientId, threadId, onFocus }: Readonly<InboxScreenProps>) {
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  const narrow = useNarrow();
  const inbox = useInbox(clientId);
  const settings = useInboxSettings();
  const focus = useThreadFocus(threadId);
  const clientName = useClientName(clientId);
  useLiveRefresh(inbox.reload, ['triage-item', 'message']);
  const [list, setList] = useState<TriageList>('new');
  const change = useCallback(
    (next: InboxFocus) => onFocus?.({ client: clientId, thread: threadId, ...next }),
    [onFocus, clientId, threadId],
  );
  const pane =
    focus.status === 'ready' ? (
      <InboxThreadPane
        thread={focus.thread}
        clientId={clientId}
        onClose={() => change({ thread: undefined })}
      />
    ) : null;
  const filters = (
    <InboxFilters
      clientId={clientId}
      clientName={clientName}
      threadUnavailable={focus.status === 'unavailable'}
      onClearClient={() => change({ client: undefined })}
    />
  );
  const view = (
    <LoadGate load={inbox.state} onRetry={inbox.reload}>
      {(screen) => (
        <InboxView
          screen={screen}
          settings={settings}
          list={list}
          busy={inbox.busy}
          notice={inbox.notice}
          onSelect={setList}
          onRetry={inbox.reload}
          onOpen={(id) => openRecord('triage-items', id)}
          onAction={(record, action) => void inbox.run(record, action)}
        />
      )}
    </LoadGate>
  );
  return (
    <FirmFrame title={copyOf('firm.inbox.title')}>
      {filters}
      {pane && narrow ? (
        pane
      ) : (
        <View style={{ flex: 1, flexDirection: 'row', gap: space.lg }}>
          <View style={{ flex: 1 }}>{view}</View>
          {pane ? <View style={{ width: PANE_WIDTH }}>{pane}</View> : null}
        </View>
      )}
    </FirmFrame>
  );
}
