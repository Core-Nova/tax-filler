import { useCallback, useEffect, useState } from 'react';
import { useLiveRefresh } from '../../firm/hooks/FirmLive';
import { usePortal } from './PortalProvider';

const CHAT = ['chat'] as const;

/**
 * AF15: the firm's messages the contact has not read yet, for the Messages tab's badge; read again on `chat.changed`
 * (every 30 seconds on a phone). 0 while live chat is off for the firm (404) or the chat cannot be read.
 */
export function usePortalUnread(): number {
  const { api, client } = usePortal();
  const [unread, setUnread] = useState(0);
  const load = useCallback(() => {
    api
      .chatState(client)
      .then((state) => setUnread(state.unread))
      .catch(() => setUnread(0));
  }, [api, client]);
  useEffect(load, [load]);
  useLiveRefresh(load, CHAT);
  return unread;
}
