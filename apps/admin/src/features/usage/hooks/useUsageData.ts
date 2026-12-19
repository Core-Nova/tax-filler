import {
  type UsageSummaryWithAnalytics,
  usageDaily,
  usageFunnel,
  usageSummary,
} from '../api/usageApi';
import type { FunnelStep, UsageDay, UsageQuery } from '../model/usage';
import { type Remote, useRemote } from './useRemote';

export function useSummary(): Remote<UsageSummaryWithAnalytics> {
  return useRemote(usageSummary, 'summary');
}

export interface RangeData {
  days: UsageDay[];
  steps: FunnelStep[];
}

async function loadRange(query: UsageQuery): Promise<RangeData> {
  const [days, steps] = await Promise.all([usageDaily(query), usageFunnel(query)]);
  return { days, steps };
}

/** Daily rows and the funnel for one valid query; null while the input is not valid. */
export function useRangeData(query: UsageQuery | null): Remote<RangeData> {
  const load = query ? () => loadRange(query) : null;
  return useRemote(load, query ? `${query.from}|${query.to}|${query.taxYear ?? ''}` : '');
}

/** Daily rows of one month (no tax year); null while the month is not valid. */
export function useMonthData(range: { from: string; to: string } | null): Remote<UsageDay[]> {
  const load = range ? () => usageDaily(range) : null;
  return useRemote(load, range ? `${range.from}|${range.to}` : '');
}
