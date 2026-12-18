import { useMemo } from 'react';
import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useAuth } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { firmChatCalls } from '../api/firmChatApi';
import { type ChatSource, useLiveChat } from '../hooks/useLiveChat';
import { ChatView } from './ChatView';

/**
 * The chat with one client on the client file (AF15): the client's portal messages and the member's answers, live,
 * with the member's offline queue and the client's "seen". The unread count shows in the title while live chat is on.
 */
export function FirmClientChat({ clientId }: { clientId: string }) {
  const auth = useAuth();
  const copyOf = useCopy();
  const source = useMemo<ChatSource>(() => {
    const calls = firmChatCalls(auth.api, clientId);
    return { scope: `firm:${clientId}`, side: 'member', ...calls };
  }, [auth.api, clientId]);
  const chat = useLiveChat(source);
  const title =
    chat.unread > 0
      ? `${copyOf('chat.firm.title')} · ${copyOf('chat.unread', { n: String(chat.unread) })}`
      : copyOf('chat.firm.title');
  return (
    <Card>
      <View testID="client-chat" style={{ gap: space.sm }}>
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        <ChatView
          inline
          lines={chat.lines}
          draft={chat.draft}
          onDraft={chat.setDraft}
          onSend={() => void chat.send()}
          onRetry={(id) => void chat.retry(id)}
          onRemove={(id) => void chat.remove(id)}
          writeKey="chat.firm.write"
          emptyKey="chat.firm.empty"
          sendKey="portal.messages.send"
        />
      </View>
    </Card>
  );
}
