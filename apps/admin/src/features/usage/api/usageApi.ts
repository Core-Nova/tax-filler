import type { components } from '@taxfiller/api-types';

import { api } from '../../../api/http';
import type { UsageAnalytics } from '../model/analytics';
import type { FunnelStep, UsageDay, UsageQuery } from '../model/usage';

export type UsageSummary = components['schemas']['UsageSummary'];
/** admin-service adds `analytics` (OP03); the BFF passes it on unchanged, so it may be missing from an older one. */
export type UsageSummaryWithAnalytics = UsageSummary & { analytics?: UsageAnalytics };

function search(q: UsageQuery): string {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  if (q.taxYear !== undefined) params.set('taxYear', String(q.taxYear));
  return params.toString();
}

export function usageSummary(): Promise<UsageSummaryWithAnalytics> {
  return api<UsageSummaryWithAnalytics>('/api/admin/usage/summary');
}

export async function usageDaily(q: UsageQuery): Promise<UsageDay[]> {
  const body = await api<{ days: UsageDay[] }>(`/api/admin/usage/daily?${search(q)}`);
  return body.days;
}

export async function usageFunnel(q: UsageQuery): Promise<FunnelStep[]> {
  const body = await api<{ steps: FunnelStep[] }>(`/api/admin/usage/funnel?${search(q)}`);
  return body.steps;
}
