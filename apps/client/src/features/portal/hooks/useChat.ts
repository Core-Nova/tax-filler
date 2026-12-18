import { useMemo } from 'react';
import { type ChatSource, useLiveChat } from '../../chat/hooks/useLiveChat';
import { usePortal } from './PortalProvider';

/**
 * The chat with the firm (AF15): messages, the contact's offline queue with optimistic bubbles and retry, the firm's
 * "seen", and live refresh on `chat.changed`. The contact's read marker moves while the chat is open.
 */
export function useChat() {
  const { api, client } = usePortal();
  const source = useMemo<ChatSource>(
    () => ({
      scope: `portal:${client ?? ''}`,
      side: 'contact',
      list: () => api.messages(client),
      send: (body, key, threadId) => api.sendMessage(body, key, client, threadId),
      state: () => api.chatState(client),
      markRead: () => api.markChatRead(client),
    }),
    [api, client],
  );
  return useLiveChat(source);
}
