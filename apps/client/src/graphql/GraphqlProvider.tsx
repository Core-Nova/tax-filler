import { Provider } from 'urql';
import { type ReactNode, useMemo, useRef } from 'react';
import type { BearerSource } from '../api/client';
import { clientInfo } from '../features/update/model/clientInfo';
import { useAuth, useI18n } from '../providers';
import { createGraphqlClient } from './client';

/**
 * The urql client for the app (GQ04). One cache per person: it is made again when someone else signs in or the
 * accountant switches to another client, so nothing of one is shown to the other. Sits inside the auth and language
 * providers; the screens reach it only through the hooks of the flagged screens (Home, Today).
 */
export function GraphqlProvider({
  baseUrl,
  bearer,
  children,
}: {
  baseUrl: string;
  bearer?: BearerSource | null;
  children: ReactNode;
}) {
  const { state } = useAuth();
  const { lang } = useI18n();
  const csrf = useRef<string | undefined>(undefined);
  const language = useRef(lang);
  language.current = lang;
  const me = state.status === 'signedIn' ? state.me : null;
  csrf.current = me?.csrfToken ?? undefined;
  const scope = me ? `${me.id}:${me.acting?.clientUserId ?? ''}` : 'signedOut';

  const client = useMemo(
    () =>
      createGraphqlClient({
        baseUrl,
        ...(bearer ? { bearer } : {}),
        csrfToken: () => csrf.current,
        language: () => language.current,
        clientInfo: clientInfo(),
      }),
    // a new client (an empty cache) for each person, as the query cache is dropped
    [baseUrl, bearer, scope],
  );
  return <Provider value={client}>{children}</Provider>;
}
