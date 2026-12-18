import { Client, type Exchange, fetchExchange, getOperationName, mapExchange } from '@urql/core';
import { cacheExchange } from '@urql/exchange-graphcache';
import { persistedExchange } from '@urql/exchange-persisted';
import type { BearerSource } from '../api/client';
import { PERSISTED_IDS, TYPENAME_TREES } from './generated';
import { withTypenames } from './typenames';

export const GRAPHQL_PATH = '/api/graphql';

export interface GraphqlClientOptions {
  /** The BFF's address without a path. */
  baseUrl: string;
  fetchImpl?: typeof fetch;
  /** The phone app's tokens (as `Api`): a bearer request carries no cookie and no CSRF token. */
  bearer?: BearerSource;
  /** The CSRF token the BFF gave with `/me` (cookie sessions); read at every request. */
  csrfToken: () => string | undefined;
  /** `bg` or `en`, sent as `Accept-Language` as the REST layer does. */
  language: () => string;
  clientInfo?: { version: string; platform: 'ios' | 'android' | 'web' };
}

/** Objects without an id of their own are stored inside their parent, not as entities. */
const EMBEDDED = [
  'HomeView',
  'HomeStage',
  'Progress',
  'HomeNext',
  'PortalHome',
  'FirmScreen',
  'Section',
] as const;

const keys = Object.fromEntries(EMBEDDED.map((type) => [type, () => null]));

/** The persisted id of an operation; none for a document that is not in the generated file. */
function idOf(document: Parameters<typeof getOperationName>[0]): string | undefined {
  const name = getOperationName(document);
  return name && name in PERSISTED_IDS
    ? PERSISTED_IDS[name as keyof typeof PERSISTED_IDS]
    : undefined;
}

/** Puts the type names the cache needs into each result (the BFF sends none). */
const typenamesExchange: Exchange = mapExchange({
  onResult(result) {
    const name = getOperationName(result.operation.query);
    const tree = name ? TYPENAME_TREES[name] : undefined;
    if (!tree || !result.data) return result;
    return { ...result, data: withTypenames(result.data, tree) };
  },
});

type Headers = Record<string, string>;

function requestHeaders(options: GraphqlClientOptions, init: RequestInit, token?: string | null) {
  const headers: Headers = { ...(init.headers as Headers), 'accept-language': options.language() };
  if (token) headers['authorization'] = `Bearer ${token}`;
  const csrf = options.csrfToken();
  if (init.method !== 'GET' && csrf && !options.bearer) headers['x-csrf-token'] = csrf;
  if (options.clientInfo) {
    headers['x-client-version'] = options.clientInfo.version;
    headers['x-client-platform'] = options.clientInfo.platform;
  }
  return headers;
}

/** Refuses a request that would carry the query text: only the id of a persisted operation goes out. */
function assertPersisted(init: RequestInit): void {
  const body = typeof init.body === 'string' ? (JSON.parse(init.body) as { query?: unknown }) : {};
  if (body.query !== undefined) throw new Error('GraphQL: a query text must not be sent');
}

/**
 * `fetch` for urql: the session cookie, the CSRF token and the client headers of the REST layer (api/client.ts), or
 * the phone's bearer token (renewed once after a 401).
 */
function sendOnce(
  options: GraphqlClientOptions,
  input: RequestInfo | URL,
  init: RequestInit,
  token?: string | null,
): Promise<Response> {
  const send = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  return send(input, {
    ...init,
    headers: requestHeaders(options, init, token),
    credentials: options.bearer ? 'omit' : 'include',
  });
}

export function persistedFetch(options: GraphqlClientOptions): typeof fetch {
  return async (input, init = {}) => {
    assertPersisted(init);
    const bearer = options.bearer;
    if (!bearer) return sendOnce(options, input, init);
    const res = await sendOnce(options, input, init, await bearer.accessToken());
    if (res.status !== 401) return res;
    const renewed = await bearer.renew();
    return renewed ? sendOnce(options, input, init, renewed) : res;
  };
}

/** urql with a normalised cache, persisted operations only (never the query text) and the same sessions as REST. */
export function createGraphqlClient(options: GraphqlClientOptions): Client {
  return new Client({
    url: `${options.baseUrl}${GRAPHQL_PATH}`,
    fetch: persistedFetch(options),
    requestPolicy: 'cache-and-network',
    exchanges: [
      cacheExchange({ keys }),
      persistedExchange({
        preferGetForPersistedQueries: false,
        enforcePersistedQueries: true,
        generateHash: (_query, document) => Promise.resolve(idOf(document)),
      }),
      typenamesExchange,
      fetchExchange,
    ],
  });
}
