import type { ObligationQuestion, PersonObligations } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAuth } from '../../../providers';
import { type PackRef, obligationsQuery } from '../api/obligationQueries';
import { type ReadFailure, readFailure } from '../../../api/query/readFailure';
import { type ProfileAnswers, answersToSend } from '../model/profile';

type ObligationsState =
  { status: 'loading' } | { status: ReadFailure } | { status: 'ready'; result: PersonObligations };

/** What the answers mean on the day [asOf] (`YYYY-MM-DD`). */
export function useObligations(
  pack: PackRef,
  questions: ObligationQuestion[],
  answers: ProfileAnswers,
  asOf: string,
): { state: ObligationsState; retry: () => void } {
  const { api } = useAuth();
  const body = useMemo(
    () => ({ asOf, answers: answersToSend(questions, answers) }),
    [asOf, questions, answers],
  );
  const query = useQuery(obligationsQuery(api, pack, body));
  return { state: stateOf(query), retry: () => void query.refetch() };
}

function stateOf(query: {
  data: PersonObligations | undefined;
  isError: boolean;
  error: unknown;
}): ObligationsState {
  if (query.data) return { status: 'ready', result: query.data };
  if (!query.isError) return { status: 'loading' };
  return { status: readFailure(query.error) };
}
