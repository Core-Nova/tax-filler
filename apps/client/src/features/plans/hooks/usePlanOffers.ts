import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { hasStatus } from '../../../api/query/apiError';
import { useAuth } from '../../../providers';
import { plansQuery } from '../api/planApi';
import type { PlanOffer, PlanTrader } from '../model/plans';

export type PlanOffersState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  /** `takesPayment` (V31): a purchase is then paid on the provider's page. */
  | { status: 'ready'; items: PlanOffer[]; takesPayment: boolean; trader?: PlanTrader };

function stateOf(query: {
  data: { items: PlanOffer[]; takesPayment?: boolean; trader?: PlanTrader } | undefined;
  isError: boolean;
  error: unknown;
}): PlanOffersState {
  if (query.data) {
    return {
      status: 'ready',
      items: query.data.items,
      takesPayment: query.data.takesPayment === true,
      ...(query.data.trader ? { trader: query.data.trader } : {}),
    };
  }
  if (!query.isError) return { status: 'loading' };
  return { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' };
}

/**
 * The plans on offer (V31). A 403 (an accountant acting for a client) or a 404 (flag off at the BFF) hides everything
 * that leads to the checkout. Read only while `enabled` (the client flag `billing.withdrawal` is on).
 */
export function usePlanOffers(enabled: boolean) {
  const { api } = useAuth();
  const query = useQuery({ ...plansQuery(api), enabled });
  const { refetch } = query;
  const reload = useCallback(() => void refetch(), [refetch]);
  return { state: stateOf(query), reload };
}
