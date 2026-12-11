import { type Href, useRouter } from 'expo-router';
import { useState } from 'react';
import { useCopy } from '../hooks/useCopy';
import { useInbox } from '../hooks/useInbox';
import { useLiveRefresh } from '../hooks/FirmLive';
import type { TriageList } from '../model/triage';
import { FirmFrame, LoadGate } from './FirmParts';
import { InboxView } from './InboxView';

/** The Inbox tab: the triage list with Assign to me, Snooze and Done as buttons. */
export function InboxScreen() {
  const router = useRouter();
  const copyOf = useCopy();
  const inbox = useInbox();
  useLiveRefresh(inbox.reload, ['triage-item', 'message']);
  const [list, setList] = useState<TriageList>('new');
  return (
    <FirmFrame title={copyOf('firm.inbox.title')}>
      <LoadGate load={inbox.state} onRetry={inbox.reload}>
        {(screen) => (
          <InboxView
            screen={screen}
            list={list}
            busy={inbox.busy}
            notice={inbox.notice}
            onSelect={setList}
            onRetry={inbox.reload}
            onOpen={(id) => router.push(`/firm/record/triage-items/${id}` as Href)}
            onAction={(record, action) => void inbox.run(record, action)}
          />
        )}
      </LoadGate>
    </FirmFrame>
  );
}
