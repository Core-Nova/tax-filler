import type { ObligationQuestions } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../providers';
import { jurisdictionsQuery } from '../../home';
import { type PackRef, obligationQuestionsQuery } from '../api/obligationQueries';
import { type ReadFailure, readFailure } from '../../../api/query/readFailure';

type PackState =
  | { status: 'loading' }
  | { status: ReadFailure }
  | { status: 'ready'; pack: PackRef; questions: ObligationQuestions };

const NO_PACK: PackRef = { country: '', year: 0 };

/** The rule pack the page is about (the newest open year of the person's country) and its questions. */
export function useObligationPack(): { state: PackState; retry: () => void } {
  const { api } = useAuth();
  const listing = useQuery(jurisdictionsQuery(api));
  const chosen = listing.data?.default;
  const pack = chosen ? { country: chosen.country, year: chosen.taxYear } : null;
  const questions = useQuery({
    ...obligationQuestionsQuery(api, pack ?? NO_PACK),
    enabled: pack !== null,
  });
  return {
    state: stateOf(listing, questions, pack),
    retry: () => void (listing.isError ? listing.refetch() : questions.refetch()),
  };
}

function stateOf(
  listing: { data: unknown; isError: boolean; error: unknown },
  questions: { data: ObligationQuestions | undefined; isError: boolean; error: unknown },
  pack: PackRef | null,
): PackState {
  if (listing.data === undefined) {
    return { status: listing.isError ? readFailure(listing.error) : 'loading' };
  }
  if (pack === null) return { status: 'unavailable' };
  if (questions.data) return { status: 'ready', pack, questions: questions.data };
  if (!questions.isError) return { status: 'loading' };
  return { status: readFailure(questions.error) };
}
