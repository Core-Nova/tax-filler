import type { components } from '@taxfiller/api-types';

import { api } from '../../../api/http';
import type { FunnelStep, UsageDay, UsageQuery } from '../model/usage';

export type UsageSummary = components['schemas']['UsageSummary'];

function search(q: UsageQuery): string {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  if (q.taxYear !== undefined) params.set('taxYear', String(q.taxYear));
  return params.toString();
}

export function usageSummary(): Promise<UsageSummary> {
  return api<UsageSummary>('/api/admin/usage/summary');
}

export async function usageDaily(q: UsageQuery): Promise<UsageDay[]> {
  const body = await api<{ days: UsageDay[] }>(`/api/admin/usage/daily?${search(q)}`);
  return body.days;
}

export async function usageFunnel(q: UsageQuery): Promise<FunnelStep[]> {
  const body = await api<{ steps: FunnelStep[] }>(`/api/admin/usage/funnel?${search(q)}`);
  return body.steps;
}
