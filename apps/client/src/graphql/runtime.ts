// The part of the GraphQL pilot (GQ04) that needs urql and its cache. GraphqlProvider loads it with `import()` the
// first time a flagged screen asks for data, so a visitor with flag `bff.graphql` off never downloads it (MB07).
// Only src/graphql imports this module.
import type { Client, OperationResult, RequestPolicy, TypedDocumentNode } from '@urql/core';
import { type GraphqlClientOptions, createGraphqlClient } from './client';

/** The pilot's operations take no variables (graphql/generated.ts). */
export type NoVariables = Record<string, never>;

/** Runs [query] and hands every result to [onResult] (the cached one first, then the network's); returns the stop. */
export function watchQuery<Data>(
  client: Client,
  query: TypedDocumentNode<Data, NoVariables>,
  requestPolicy: RequestPolicy | undefined,
  onResult: (result: OperationResult<Data>) => void,
): () => void {
  const subscription = client
    .query(query, {}, requestPolicy ? { requestPolicy } : undefined)
    .subscribe(onResult);
  return () => subscription.unsubscribe();
}

/** A person's client and the way to read through it, as GraphqlProvider hands them to the hooks. */
export interface GraphqlRuntime {
  client: Client;
  watchQuery: typeof watchQuery;
}

/** Makes the client of one person (graphql/client.ts). */
export function connect(options: GraphqlClientOptions): GraphqlRuntime {
  return { client: createGraphqlClient(options), watchQuery };
}
