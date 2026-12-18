import { useCallback, useEffect, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { subscribeOnline } from '../../questionnaire/api/connectivity';
import { RETRY_EVERY_MS } from '../../questionnaire/model/saveStatus';
import { getChatOutbox } from '../api/chatOutboxInstance';
import type { QueuedMessage } from '../model/chatOutbox';

/** Sends one queued message to the server with its kept idempotency key. */
export type SendBody = (body: string, key: string) => Promise<unknown>;

/**
 * The chat's offline queue for one chat (AF15 on MB06): a written message goes into the queue at once (an optimistic
 * bubble), is sent in order, and is sent again when the connection comes back, every 15 seconds while one waits, or on
 * "Retry". [onSent] runs after messages went through (the screen reads the chat again).
 */
export function useChatOutbox(userId: string, scope: string, send: SendBody, onSent: () => void) {
  const [queued, setQueued] = useState<QueuedMessage[]>([]);
  const [inFlight, setInFlight] = useState<string | undefined>(undefined);
  const latest = useRef({ send, onSent });
  latest.current = { send, onSent };

  const refresh = useCallback(async () => {
    setQueued(await getChatOutbox().of(userId, scope));
  }, [userId, scope]);

  const flush = useCallback(async () => {
    const result = await getChatOutbox().flush(
      async (item) => {
        setInFlight(item.localId);
        await latest.current.send(item.body, item.key);
      },
      userId,
      scope,
    );
    setInFlight(undefined);
    await refresh();
    if (result.sent > 0) latest.current.onSent();
  }, [userId, scope, refresh]);

  const write = useCallback(
    async (body: string) => {
      await getChatOutbox().add({
        localId: newIdempotencyKey(),
        key: newIdempotencyKey(),
        userId,
        scope,
        body,
        createdAt: new Date().toISOString(),
      });
      await refresh();
      await flush();
    },
    [userId, scope, refresh, flush],
  );

  const retry = useCallback(
    async (localId: string) => {
      await getChatOutbox().retry(localId);
      await flush();
    },
    [flush],
  );

  const remove = useCallback(
    async (localId: string) => {
      await getChatOutbox().remove(localId);
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void flush();
    return subscribeOnline(() => void flush());
  }, [flush]);

  const waiting = queued.some((q) => !q.failed);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => void flush(), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [waiting, flush]);

  return { queued, inFlight, write, retry, remove };
}
