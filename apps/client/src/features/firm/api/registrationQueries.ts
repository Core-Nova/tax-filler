import type { RecordEnvelope, RegistrationTypes } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import type { Requester } from './jobRequestsQueries';

const BASE = '/api/firm/v1';

/** The kinds of registration and certificate of the country (404 while `firm.registrations` is off for the firm). */
export const registrationTypesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.registrationTypes.list(),
    queryFn: () =>
      api.request<RegistrationTypes>('GET', `${BASE}/registration-types`, undefined, {
        retries: 0,
      }),
    staleTime: STALE_MS.reference,
  });

/** Makes the jobs that follow an entry, one per key; one that has its job is not made again. */
export const makeFollowUps = (
  api: Requester,
  id: string,
  keys: string[],
  language: 'bg' | 'en',
): Promise<RecordEnvelope> =>
  api.request<RecordEnvelope>(
    'POST',
    `${BASE}/registrations/${encodeURIComponent(id)}/follow-ups`,
    { keys },
    { language },
  );
