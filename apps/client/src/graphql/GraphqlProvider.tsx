import { type ReactNode, createContext, useContext, useMemo, useRef } from 'react';
import type { BearerSource, Me } from '../api/client';
import type { Language } from '../i18n/messages';
import { clientInfo } from '../features/update/model/clientInfo';
import type { GraphqlClientOptions } from './client';
import type { GraphqlRuntime } from './runtime';

/**
 * The urql client of one person, made on first use. urql and its cache are in `runtime.ts`, loaded with `import()`
 * only when a flagged screen asks for data, so the app's first load does not carry them (MB07).
 */
export class LazyGraphqlClient {
  private made: Promise<GraphqlRuntime> | undefined;

  constructor(private readonly options: GraphqlClientOptions) {}

  /** One promise for every reader: hooks that ask in the same render subscribe together and share one request. */
  get(): Promise<GraphqlRuntime> {
    this.made ??= import('./runtime').then((runtime) => runtime.connect(this.options));
    return this.made;
  }
}

const GraphqlContext = createContext<LazyGraphqlClient | null>(null);

/** The client of the person signed in now; the hooks of the flagged screens read through it (useGraphqlQuery). */
export function useGraphqlClient(): LazyGraphqlClient {
  const client = useContext(GraphqlContext);
  if (!client) throw new Error('GraphQL provider missing');
  return client;
}

/**
 * The GraphQL client for the app (GQ04). One cache per person: it is made again when someone else signs in or the
 * accountant switches to another client, so nothing of one is shown to the other. Sits inside the auth and language
 * providers; the screens reach it only through the hooks of the flagged screens (Home, Today).
 */
export function GraphqlProvider({
  baseUrl,
  bearer,
  me,
  lang,
  children,
}: {
  baseUrl: string;
  /** The person signed in now, or null; the providers above hand it down. */
  me: Me | null;
  lang: Language;
  bearer?: BearerSource | null;
  children: ReactNode;
}) {
  const csrf = useRef<string | undefined>(undefined);
  const language = useRef(lang);
  language.current = lang;
  csrf.current = me?.csrfToken ?? undefined;
  const scope = me ? `${me.id}:${me.acting?.clientUserId ?? ''}` : 'signedOut';

  const client = useMemo(
    () =>
      new LazyGraphqlClient({
        baseUrl,
        ...(bearer ? { bearer } : {}),
        csrfToken: () => csrf.current,
        language: () => language.current,
        clientInfo: clientInfo(),
      }),
    // a new client (an empty cache) for each person, as the query cache is dropped
    [baseUrl, bearer, scope],
  );
  return <GraphqlContext.Provider value={client}>{children}</GraphqlContext.Provider>;
}
