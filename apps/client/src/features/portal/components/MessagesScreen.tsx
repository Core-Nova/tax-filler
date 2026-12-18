import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { useChat } from '../hooks/useChat';
import { AwayBanner } from './AwayBanner';
import { FeedbackCard } from './FeedbackCard';
import { MessagesView } from './MessagesView';
import { EntitySwitcher, PortalGate } from './PortalParts';

/** The Messages tab: the chat of the client group with the firm, live (AF15). */
export function MessagesScreen() {
  const copyOf = useCopy();
  const chat = useChat();
  return (
    <FirmFrame title={copyOf('portal.tab.messages')} header={<EntitySwitcher />}>
      <AwayBanner />
      <PortalGate load={chat.state} name="messages" onRetry={chat.reload}>
        {() => (
          <MessagesView
            lines={chat.lines}
            draft={chat.draft}
            onDraft={chat.setDraft}
            onSend={() => void chat.send()}
            onRetry={(id) => void chat.retry(id)}
            onRemove={(id) => void chat.remove(id)}
          />
        )}
      </PortalGate>
      <FeedbackCard />
    </FirmFrame>
  );
}
