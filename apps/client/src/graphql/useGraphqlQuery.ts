import type { CombinedError, RequestPolicy, TypedDocumentNode } from '@urql/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGraphqlClient } from './GraphqlProvider';
import type { NoVariables } from './runtime';

/** What a GraphQL read gives a screen: the shape urql's `useQuery` gave (GQ04). */
export interface GraphqlRead<Data> {
  data: Data | undefined;
  error: CombinedError | undefined;
  fetching: boolean;
}

interface Run {
  count: number;
  policy?: RequestPolicy;
}

/** The last answer and the read it answered (a new read starts whenever the client, the query or `execute` change). */
interface Answer<Data> {
  data: Data | undefined;
  error: CombinedError | undefined;
  answered: object | null;
}

/**
 * The code could not be loaded (offline while the GraphQL part of the app was not yet downloaded): the network error
 * the screens already handle (graphql/errors.ts reads `networkError`).
 */
function loadFailure(cause: unknown): CombinedError {
  return {
    name: 'CombinedError',
    message: 'GraphQL code not loaded',
    networkError: cause,
    graphQLErrors: [],
  } as unknown as CombinedError;
}

/**
 * Reads [query] through the person's client, as urql's `useQuery` did, without loading urql until a read starts
 * (MB07). Paused while [pause]; `execute` asks again (`network-only` past the cache). The last answer stays while a
 * new one is on its way; `fetching` is true from the render that starts a read until its first answer.
 */
export function useGraphqlQuery<Data>(
  query: TypedDocumentNode<Data, NoVariables>,
  pause: boolean,
): [GraphqlRead<Data>, (policy?: RequestPolicy) => void] {
  const client = useGraphqlClient();
  const [run, setRun] = useState<Run>({ count: 0 });
  const [answer, setAnswer] = useState<Answer<Data>>({
    data: undefined,
    error: undefined,
    answered: null,
  });
  // one token per read: a result counts for the read that is current
  const read = useMemo(() => (pause ? null : { client, query, run }), [client, query, pause, run]);

  useEffect(() => {
    if (!read) return undefined;
    let live = true;
    let stop: (() => void) | undefined;
    read.client
      .get()
      .then((runtime) => {
        if (!live) return;
        stop = runtime.watchQuery(runtime.client, read.query, read.run.policy, (result) =>
          setAnswer({ data: result.data, error: result.error, answered: read }),
        );
      })
      .catch((cause: unknown) => {
        if (live) setAnswer((last) => ({ ...last, error: loadFailure(cause), answered: read }));
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [read]);

  const execute = useCallback(
    (policy?: RequestPolicy) =>
      setRun((last) => ({ count: last.count + 1, ...(policy ? { policy } : {}) })),
    [],
  );
  const fetching = read !== null && answer.answered !== read;
  return [{ data: answer.data, error: answer.error, fetching }, execute];
}
