import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiRequest } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import type { PlanPurchaseBody, PlanWithdrawalBody } from '../model/plans';

/** `GET /api/v1/plan-purchases`: the account's paid plans; always read fresh (a withdrawal changes them). 404 while the flag is off. */
export const planPurchasesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.planPurchases(),
    queryFn: () => apiGet(api, '/api/v1/plan-purchases'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/account/email`: the address the receipt of a withdrawal goes to, shown in the statement. */
export const accountEmailQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.email(),
    queryFn: () => apiGet(api, '/api/v1/account/email'),
    staleTime: STALE_MS.live,
  });

/** `POST /api/v1/plan-purchases/{id}/withdrawal`: the online withdrawal statement. Sending it again answers the first. */
export const withdrawFromPlan = (api: Requester, id: string, body: PlanWithdrawalBody) =>
  apiRequest(api, 'post', '/api/v1/plan-purchases/{id}/withdrawal', { params: { id }, body });

/** `GET /api/v1/plans`: the plans on offer now (empty while none is configured); read fresh, the terms may change. 404 while the flag is off. */
export const plansQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.plans(),
    queryFn: () => apiGet(api, '/api/v1/plans'),
    staleTime: STALE_MS.live,
  });

/** `POST /api/v1/plan-purchases`: one checkout attempt; `key` is its `Idempotency-Key`, sent again on a repeat. */
export const purchasePlan = (api: Requester, body: PlanPurchaseBody, key: string) =>
  apiRequest(api, 'post', '/api/v1/plan-purchases', {
    body,
    extra: { idempotencyKey: key, retries: 0 },
  });

/** `POST /api/v1/plan-purchases/{id}/checkout` (V31): the payment provider's page for a purchase's price. */
export const checkoutPlanPurchase = (api: Requester, id: string) =>
  apiRequest(api, 'post', '/api/v1/plan-purchases/{id}/checkout', {
    params: { id },
    extra: { retries: 0 },
  });
