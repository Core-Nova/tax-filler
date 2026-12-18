import type { CombinedError } from '@urql/core';

/**
 * What a result says went wrong, in the terms of the REST layer. A refused part is a null field with an entry in
 * `errors` whose `extensions.code` is the REST route's problem code (contracts/graphql/schema.graphql); a request that
 * never got an answer is `network`; an answer without a code is `generic`.
 */
export interface Refusals {
  /** The code of each refused root field (`home`, `cases`, `firmToday`, ...). */
  byField: Record<string, string>;
  /** The request itself failed: no usable answer at all. */
  transport: string | null;
}

const NONE: Refusals = { byField: {}, transport: null };

export function refusalsOf(error: CombinedError | undefined): Refusals {
  if (!error) return NONE;
  const byField: Record<string, string> = {};
  for (const e of error.graphQLErrors) {
    const root = e.path?.[0];
    const code = typeof e.extensions?.code === 'string' ? e.extensions.code : 'generic';
    if (typeof root === 'string' && !(root in byField)) byField[root] = code;
  }
  const hasField = Object.keys(byField).length > 0;
  const transport = error.networkError ? 'network' : hasField ? null : 'generic';
  return { byField, transport };
}

/** The code the REST hooks would have raised for a failed read of [field]. */
export function failureCode(error: CombinedError | undefined, field: string): string {
  const refusals = refusalsOf(error);
  return refusals.byField[field] ?? refusals.transport ?? 'generic';
}

/**
 * A copy as the REST answer has it: without the nulls (REST leaves an absent optional field out, GraphQL sends null)
 * and without the `__typename` the cache adds.
 */
export function withoutNulls<T extends object>(value: T): T {
  const entries = Object.entries(value).filter(([k, v]) => v !== null && k !== '__typename');
  return Object.fromEntries(entries) as T;
}
