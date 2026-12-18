import { queryOptions } from '@tanstack/react-query';
import type { Api } from '../../../api/client';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import type { TimerState, TimerTarget, TimeSettings } from '../model/timer';

/** The part of `Api` time tracking uses; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

const BASE = '/api/firm/v1';

/** `GET /api/firm/v1/timer`: the member's own timer, kept by the server (404 while `firm.time_tracking` is off). */
export const timerQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.firmTime.timer(),
    queryFn: () => api.request<TimerState>('GET', `${BASE}/timer`, undefined, { retries: 0 }),
    staleTime: STALE_MS.live,
    retry: false,
  });

/** `GET /api/firm/v1/time-settings`: the rounding and the rates (cost rates only for a member who manages the firm). */
export const timeSettingsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.firmTime.settings(),
    queryFn: () =>
      api.request<TimeSettings>('GET', `${BASE}/time-settings`, undefined, { retries: 0 }),
    staleTime: STALE_MS.list,
    retry: false,
  });

export const timerCalls = (api: Requester) => ({
  start: (target: TimerTarget) => api.request<TimerState>('POST', `${BASE}/timer/start`, target),
  pause: () => api.request<TimerState>('POST', `${BASE}/timer/pause`, {}),
  resume: () => api.request<TimerState>('POST', `${BASE}/timer/resume`, {}),
  stop: (note?: string) =>
    api.request<{ minutes: number }>('POST', `${BASE}/timer/stop`, note ? { note } : {}),
  discard: () => api.request<void>('DELETE', `${BASE}/timer`),
});

export const timeSettingsCalls = (api: Requester) => ({
  rounding: (minutes: number, mode: 'up' | 'nearest') =>
    api.request<void>('PUT', `${BASE}/time-settings/rounding`, { minutes, mode }),
  member: (memberId: string, rates: { billableRate: number | null; costRate?: number | null }) =>
    api.request<void>('PUT', `${BASE}/time-settings/members/${memberId}`, rates),
  service: (
    serviceKey: string,
    rates: { billableRate: number | null; billable?: boolean | null },
  ) =>
    api.request<void>(
      'PUT',
      `${BASE}/time-settings/services/${encodeURIComponent(serviceKey)}`,
      rates,
    ),
});
