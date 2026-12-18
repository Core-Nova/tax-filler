import type { RecordEnvelope, RecordPage } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import type { Api } from '../../../api/client';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import type { bodyOf } from '../model/jobRequests';

/** The part of `Api` the job's request card uses; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

const BASE = '/api/firm/v1/requests';

/** `GET /api/firm/v1/requests?client=`: the document requests of a client group (the card keeps those of its job). */
export const clientRequestsQuery = (api: Requester, clientId: string, language: string) =>
  queryOptions({
    queryKey: queryKeys.jobRequests.ofClient(clientId),
    queryFn: () =>
      api.request<RecordPage>(
        'GET',
        `${BASE}?client=${encodeURIComponent(clientId)}&limit=100`,
        undefined,
        {
          retries: 0,
          language,
        },
      ),
    staleTime: STALE_MS.live,
  });

export const jobRequestCalls = (api: Requester, language: string) => ({
  /** Sends a request to the client (one idempotency key per attempt of the form). */
  create: (body: ReturnType<typeof bodyOf>, key: string = newIdempotencyKey()) =>
    api.request<RecordEnvelope>('POST', BASE, body, { idempotencyKey: key, language }),
  /** The nudge: the service counts it and asks notification-service (202, no body). */
  remind: (id: string) => api.request<void>('POST', `${BASE}/${encodeURIComponent(id)}/remind`),
});
