import type { RecordEnvelope } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import { threadQuery } from '../api/inboxQueries';
import { titleOf } from '../model/rows';
import { useFirm } from './FirmProvider';

/** The thread an inbox address names: none asked for, being read, not available to this member, or the thread. */
export type ThreadFocus =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; thread: RecordEnvelope };

/**
 * Reads one thread by id (`GET /api/firm/v1/threads/{id}`) with the member's own token. Any failure of the read (404 for a
 * deleted thread, a restricted client or another firm's thread, or a network error) is `unavailable`: the inbox then
 * says so in a short note instead of an error screen.
 */
export function useThreadFocus(threadId: string | undefined): ThreadFocus {
  const auth = useAuth().api;
  const query = useQuery({ ...threadQuery(auth, threadId ?? ''), enabled: Boolean(threadId) });
  if (!threadId) return { status: 'none' };
  if (query.data) return { status: 'ready', thread: query.data };
  return query.isError ? { status: 'unavailable' } : { status: 'loading' };
}

/** The name of one client group for the filter chip; undefined while it loads or when it cannot be read. */
export function useClientName(clientId: string | undefined): string | undefined {
  const { api } = useFirm();
  const [named, setNamed] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!clientId) return undefined;
    let alive = true;
    api
      .get('clients', clientId)
      .then((client) => {
        if (alive) setNamed({ id: clientId, name: titleOf(client) });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, clientId]);
  return named && named.id === clientId ? named.name : undefined;
}
