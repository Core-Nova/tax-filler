import type { PersonObligationsRequest } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type Requester, apiGet, apiRequest } from '../../../api/typed';
import type { ProfileAnswers } from '../model/profile';

/** Which rule pack is asked. */
export interface PackRef {
  country: string;
  year: number;
}

const NO_ANSWERS: ProfileAnswers = {};

/** The questions of the short profile (rule pack data, the same for everyone). */
export const obligationQuestionsQuery = (api: Requester, pack: PackRef) =>
  queryOptions({
    queryKey: queryKeys.obligations.questions(pack.country, pack.year),
    queryFn: () =>
      apiGet(api, '/api/v1/jurisdictions/{country}/{year}/obligation-questions', {
        params: { ...pack },
      }),
    staleTime: STALE_MS.reference,
  });

/**
 * The person's answers, in memory only: the entry has no request behind it. They live in the query cache because that is
 * where the app drops everything of a person when they sign out or another person signs in (providers.tsx); they are
 * never written to the device and are gone when the app or the page is closed.
 */
export const obligationAnswersQuery = (pack: PackRef) =>
  queryOptions({
    queryKey: queryKeys.obligations.answers(pack.country, pack.year),
    queryFn: () => NO_ANSWERS,
    initialData: NO_ANSWERS,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });

/**
 * What the answers mean. The same answers on the same day always give the same result, so it is not asked again by
 * itself; it is dropped as soon as no screen shows it.
 */
export const obligationsQuery = (api: Requester, pack: PackRef, body: PersonObligationsRequest) =>
  queryOptions({
    queryKey: queryKeys.obligations.result(pack.country, pack.year, body),
    queryFn: () =>
      apiRequest(api, 'post', '/api/v1/jurisdictions/{country}/{year}/obligations', {
        params: { ...pack },
        body,
      }),
    staleTime: Infinity,
    gcTime: 0,
  });
