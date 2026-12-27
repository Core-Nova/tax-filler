import type { AdvanceTaxInput, AdvanceTaxResult } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { type ReadFailure, readFailure } from '../../../api/query/readFailure';
import { useAuth } from '../../../providers';
import { type PackRef, resultQuery } from '../api/advanceTaxQueries';

type ResultState =
  { status: 'loading' } | { status: ReadFailure } | { status: 'ready'; result: AdvanceTaxResult };

/** The computed quarters for these amounts. */
export function useResult(
  pack: PackRef,
  input: AdvanceTaxInput,
): { state: ResultState; retry: () => void } {
  const { api } = useAuth();
  const query = useQuery(resultQuery(api, pack, input));
  return { state: stateOf(query), retry: () => void query.refetch() };
}

function stateOf(query: {
  data: AdvanceTaxResult | undefined;
  isError: boolean;
  error: unknown;
}): ResultState {
  if (query.data) return { status: 'ready', result: query.data };
  return { status: query.isError ? readFailure(query.error) : 'loading' };
}
