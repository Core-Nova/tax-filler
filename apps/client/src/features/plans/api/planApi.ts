import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiRequest } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import type { PlanWithdrawalBody } from '../model/plans';

/** `GET /api/v1/plan-purchases`: the account's paid plans; always read fresh (a withdrawal changes them). 404 while the flag is off. */
export const planPurchasesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.planPurchases(),
    queryFn: () => apiGet(api, '/api/v1/plan-purchases'),
    staleTime: STALE_MS.live,
  });

/** `POST /api/v1/plan-purchases/{id}/withdrawal`: the online withdrawal statement. Sending it again answers the first. */
export const withdrawFromPlan = (api: Requester, id: string, body: PlanWithdrawalBody) =>
  apiRequest(api, 'post', '/api/v1/plan-purchases/{id}/withdrawal', { params: { id }, body });
