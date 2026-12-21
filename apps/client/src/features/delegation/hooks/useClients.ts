import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../../api/attempt';
import { clientsQuery } from '../api/delegationQueries';
import type { ClientEntry } from '../model/delegation';

export type ClientsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; clients: ClientEntry[] };

/** Where an accountant lands after opening a client: the review of the return. */
export const CLIENT_LANDING = '/review';

/** The accountant's clients, and "open" which enters the client's context (acting) and goes to the return. */
export function useClients() {
  const { api, reload: reloadMe } = useAuth();
  const router = useRouter();
  const query = useQuery(clientsQuery(api));
  const [opening, setOpening] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const load = useCallback(() => void query.refetch(), [query.refetch]);
  const state: ClientsState = query.data
    ? { status: 'ready', clients: query.data }
    : query.isError
      ? { status: 'error' }
      : { status: 'loading' };

  const open = useCallback(
    async (grantId: string) => {
      setOpening(grantId);
      setErrorCode(null);
      const result = await attempt(() => api.openClient(grantId));
      if (!result.ok) {
        setOpening(null);
        setErrorCode(result.code);
        // the grant may have ended meanwhile: show the list as it is now
        load();
        return;
      }
      await reloadMe(); // `me.acting` is set now: the banner shows
      setOpening(null);
      router.push(toHref(CLIENT_LANDING));
    },
    [api, load, reloadMe, router],
  );

  return { state, reload: load, open, opening, errorCode };
}
