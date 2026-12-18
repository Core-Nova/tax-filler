import type { RecordEnvelope } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { threadCalls, threadMessagesQuery, threadQuery } from '../api/inboxQueries';
import { attachmentsOf, threadStatesOf, toggled } from '../model/threadStates';
import { titleOf } from '../model/rows';
import { useFirm } from './FirmProvider';

/**
 * The thread of an inbox item with its states (AF13): who owes the next answer, unread for me, the entity tags and the
 * attachments. A 404 from the BFF means the firm's thread states are off; `states` is then null and nothing shows.
 */
export function useThreadStates(threadId: string | undefined, clientId: string | undefined) {
  const auth = useAuth().api;
  const { api } = useFirm();
  const thread = useQuery({ ...threadQuery(auth, threadId ?? ''), enabled: Boolean(threadId) });
  const states = thread.data ? threadStatesOf(thread.data) : null;
  const messages = useQuery(threadMessagesQuery(auth, threadId ?? '', states !== null));
  const [entities, setEntities] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!clientId || states === null) return undefined;
    let alive = true;
    api
      .list('entities', { client: clientId, limit: 50 })
      .then((page) => alive && setEntities(page.items.map((e) => ({ id: e.id, name: titleOf(e) }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, clientId, states === null]);

  const mark = useApiMutation<RecordEnvelope, boolean>({
    mutationFn: (read) => threadCalls(auth).mark(threadId ?? '', read),
    invalidates: [queryKeys.firmInbox.thread(threadId ?? '')],
    onError: () => setFailed(true),
  });
  const tag = useApiMutation<RecordEnvelope, string>({
    mutationFn: (entityId) =>
      api.edit(
        'threads',
        threadId ?? '',
        { entityIds: toggled(states?.entityIds ?? [], entityId) },
        thread.data?.version ?? 1,
      ),
    invalidates: [queryKeys.firmInbox.thread(threadId ?? '')],
    onError: () => setFailed(true),
  });
  const markRead = useCallback(
    (read: boolean) => {
      setFailed(false);
      mark.mutate(read);
    },
    [mark],
  );
  const toggleEntity = useCallback(
    (entityId: string) => {
      setFailed(false);
      tag.mutate(entityId);
    },
    [tag],
  );

  return {
    states,
    entities,
    attachments: attachmentsOf(messages.data?.items ?? []),
    busy: mark.isPending || tag.isPending,
    failed,
    markRead,
    toggleEntity,
  };
}
