import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../api/attempt';
import type { ClientEntry } from '../model/delegation';

export type ClientsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; clients: ClientEntry[] };

/** Where an accountant lands after opening a client: the review of the return. */
export const CLIENT_LANDING = '/review';

/** The accountant's clients, and "open" which enters the client's context (acting) and goes to the return. */
export function useClients() {
  const { api, reload: reloadMe } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<ClientsState>({ status: 'loading' });
  const [opening, setOpening] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .clients()
      .then((clients) => setState({ status: 'ready', clients }))
      .catch(() => setState((prev) => (prev.status === 'ready' ? prev : { status: 'error' })));
  }, [api]);
  useEffect(load, [load]);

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
      router.push(CLIENT_LANDING as Href);
    },
    [api, load, reloadMe, router],
  );

  return { state, reload: load, open, opening, errorCode };
}
