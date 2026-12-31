import type { AcceptedDocument, LegalAcceptances, RecordPage } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import type { Api } from '../../../api/client';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';

/** The part of `Api` the firm's acceptances use; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

const PATH = '/api/firm/v1/firm/acceptances';

/** `GET /api/firm/v1/firm/acceptances`: what the firm accepted and what is missing (V46). */
export const firmAcceptancesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.legalAcceptance.firm(),
    queryFn: () => api.request<LegalAcceptances>('GET', PATH, undefined, { retries: 0 }),
    staleTime: STALE_MS.live,
  });

/** The members, to name who accepted. */
export const acceptingMembersQuery = (api: Requester, enabled: boolean) =>
  queryOptions({
    queryKey: queryKeys.legalAcceptance.members(),
    queryFn: () =>
      api.request<RecordPage>('GET', '/api/firm/v1/members?limit=100', undefined, { retries: 0 }),
    enabled,
    staleTime: STALE_MS.live,
  });

export const acceptForFirm = (api: Requester, acceptances: AcceptedDocument[]) =>
  api.request<LegalAcceptances>('POST', PATH, { acceptances });
