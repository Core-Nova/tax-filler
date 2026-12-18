import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { timeSettingsCalls, timeSettingsQuery } from '../api/timeTrackingQueries';

type Rounding = { minutes: number; mode: 'up' | 'nearest' };
type MemberRates = { memberId: string; billableRate: number | null; costRate: number | null };
type ServiceRates = { serviceKey: string; billableRate: number | null; billable: boolean | null };

/**
 * AF24: the firm's rounding rule and rates for a member who manages the firm. `settings` is undefined while loading and
 * null while `firm.time_tracking` is off (or the read failed): the card is not shown. Each change stores nothing itself
 * and asks again, so the card shows what the service kept; `problem` is the service's code for the last refusal.
 */
export function useTimeSettings() {
  const { api } = useAuth();
  const calls = timeSettingsCalls(api);
  const read = useQuery(timeSettingsQuery(api));
  const [problem, setProblem] = useState<string | null>(null);
  const options = {
    invalidates: [queryKeys.firmTime.settings()],
    onSuccess: () => setProblem(null),
    onError: (error: unknown) => setProblem(errorCodeOf(error) || 'generic'),
  };
  const rounding = useApiMutation<void, Rounding>({
    mutationFn: (r) => calls.rounding(r.minutes, r.mode),
    ...options,
  });
  const member = useApiMutation<void, MemberRates>({
    mutationFn: (r) =>
      calls.member(r.memberId, { billableRate: r.billableRate, costRate: r.costRate }),
    ...options,
  });
  const service = useApiMutation<void, ServiceRates>({
    mutationFn: (r) =>
      calls.service(r.serviceKey, { billableRate: r.billableRate, billable: r.billable }),
    ...options,
  });
  return {
    settings: read.isError ? null : read.data,
    saving: rounding.isPending || member.isPending || service.isPending,
    problem,
    setRounding: useCallback((r: Rounding) => rounding.mutate(r), [rounding]),
    setMember: useCallback((r: MemberRates) => member.mutate(r), [member]),
    setService: useCallback((r: ServiceRates) => service.mutate(r), [service]),
  };
}
