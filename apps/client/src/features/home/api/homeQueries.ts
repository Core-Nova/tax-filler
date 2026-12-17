import { queryOptions } from '@tanstack/react-query';
import { apiGet } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { STALE_MS } from '../../../api/query/queryClient';
import { queryKeys } from '../../../api/query/keys';

/** `GET /api/v1/home`: the five stages and the one place to continue. */
export const homeQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.home.view(),
    queryFn: () => apiGet(api, '/api/v1/home'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/cases`: the person's cases. */
export const casesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.cases.list(),
    queryFn: () => apiGet(api, '/api/v1/cases'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/jurisdictions`: the countries and tax years the person may start a return in (reference data). */
export const jurisdictionsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.jurisdictions.list(),
    queryFn: () => apiGet(api, '/api/v1/jurisdictions'),
    staleTime: STALE_MS.reference,
  });
