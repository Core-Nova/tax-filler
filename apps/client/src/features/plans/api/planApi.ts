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

/** The open tax years per country, the choices of a one-return plan (`GET /api/v1/jurisdictions`). */
export const planReturnsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.planReturns(),
    queryFn: () => apiGet(api, '/api/v1/jurisdictions'),
    staleTime: STALE_MS.reference,
  });

/** V42: the plan's own terms at the version sold. */
export const planTermsQuery = (
  api: Requester,
  key: string,
  version: string,
  language: 'bg' | 'en',
) =>
  queryOptions({
    queryKey: queryKeys.account.planTerms(key, version, language),
    queryFn: () =>
      apiGet(api, '/api/v1/plans/{key}/terms/{version}', {
        params: { key, version },
        query: { language },
      }),
    staleTime: STALE_MS.list,
  });

/** V42: the confirmation of the contract as stored when it was made. */
export const planConfirmationQuery = (api: Requester, id: string, language: 'bg' | 'en') =>
  queryOptions({
    queryKey: queryKeys.account.planConfirmation(id, language),
    queryFn: () =>
      apiGet(api, '/api/v1/plan-purchases/{id}/confirmation', {
        params: { id },
        query: { language },
      }),
    staleTime: STALE_MS.list,
  });

/** V42: what still runs or is owed, with what each would pay back now; always read fresh. */
export const planClosingQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.planClosing(),
    queryFn: () => apiGet(api, '/api/v1/plan-purchases/closing-check'),
    staleTime: STALE_MS.live,
  });

/** `POST /api/v1/plan-purchases/{id}/termination` (V42). Ending again answers the first ending. */
export const endPlanContract = (api: Requester, id: string) =>
  apiRequest(api, 'post', '/api/v1/plan-purchases/{id}/termination', {
    params: { id },
    extra: { retries: 0 },
  });
