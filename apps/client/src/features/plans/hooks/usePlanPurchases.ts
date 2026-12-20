import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { hasStatus } from '../../../api/query/apiError';
import { useAuth } from '../../../providers';
import { planPurchasesQuery } from '../api/planApi';
import type { PlanPurchase } from '../model/plans';

export type PlanPurchasesState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; items: PlanPurchase[] };

function stateOf(query: {
  data: { items: PlanPurchase[] } | undefined;
  isError: boolean;
  error: unknown;
}): PlanPurchasesState {
  if (query.data) return { status: 'ready', items: query.data.items };
  if (!query.isError) return { status: 'loading' };
  return { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' };
}

/**
 * The account's paid plans (V14). A 403 (someone acting for the owner) or a 404 (flag off at the BFF) hides the section:
 * plans are the owner's own. Read only while `enabled` (the client flag `billing.withdrawal` is on).
 */
export function usePlanPurchases(enabled: boolean) {
  const { api } = useAuth();
  const query = useQuery({ ...planPurchasesQuery(api), enabled });
  const { refetch } = query;
  const reload = useCallback(() => void refetch(), [refetch]);
  return { state: stateOf(query), reload };
}
