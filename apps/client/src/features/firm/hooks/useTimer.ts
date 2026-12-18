import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { timerCalls, timerQuery } from '../api/timeTrackingQueries';
import {
  elapsedNow,
  minutesOf,
  type RunningTimer,
  timerProblemKey,
  type TimerState,
  type TimerTarget,
} from '../model/timer';

/** The last outcome as a copy key and its values (`firm.timer.started`, `firm.timer.stopped` with minutes, an error). */
export interface TimerNotice {
  key: string;
  values?: Record<string, string>;
}

/**
 * AF24: the member's timer, which the server keeps (so it is still there after the app restarts), with start, pause,
 * resume, stop and discard. `status` is `hidden` while `firm.time_tracking` is off for the firm (the read answers 404) or
 * the member may not log time: nothing about a timer is shown. `seconds` counts on from the server's reading once a
 * second while the timer runs, and `onLogged` is called when a stop made an entry, so a week view can read it again.
 */
export function useTimer(onLogged?: () => void) {
  const { api } = useAuth();
  const client = useQueryClient();
  const read = useQuery(timerQuery(api));
  const calls = timerCalls(api);
  const [notice, setNotice] = useState<TimerNotice | null>(null);
  const timer: RunningTimer | null = read.data?.timer ?? null;
  const [now, setNow] = useState(() => Date.now());
  const running = timer !== null && !timer.paused;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const store = useCallback(
    (state: TimerState) => {
      client.setQueryData(queryKeys.firmTime.timer(), state);
      setNow(Date.now());
    },
    [client],
  );
  const failed = useCallback(
    (error: unknown) => setNotice({ key: timerProblemKey(errorCodeOf(error)) }),
    [],
  );
  const start = useApiMutation<TimerState, TimerTarget>({
    mutationFn: (target) => calls.start(target),
    onSuccess: (state) => {
      store(state);
      setNotice(
        state.stoppedMinutes
          ? { key: 'firm.timer.startedStopped', values: { minutes: String(state.stoppedMinutes) } }
          : { key: 'firm.timer.started' },
      );
      if (state.stoppedEntryId) onLogged?.();
    },
    onError: failed,
  });
  const pause = useApiMutation<TimerState>({
    mutationFn: () => calls.pause(),
    onSuccess: (state) => {
      store(state);
      setNotice({ key: 'firm.timer.paused' });
    },
    onError: failed,
  });
  const resume = useApiMutation<TimerState>({
    mutationFn: () => calls.resume(),
    onSuccess: (state) => {
      store(state);
      setNotice({ key: 'firm.timer.resumed' });
    },
    onError: failed,
  });
  const stop = useApiMutation<{ minutes: number }>({
    mutationFn: () => calls.stop(),
    onSuccess: (result) => {
      client.setQueryData<TimerState>(queryKeys.firmTime.timer(), (old) => ({
        serverTime: old?.serverTime ?? new Date().toISOString(),
        timer: null,
      }));
      setNotice(
        result.minutes > 0
          ? { key: 'firm.timer.stopped', values: { minutes: String(result.minutes) } }
          : { key: 'firm.timer.discarded' },
      );
      onLogged?.();
    },
    onError: failed,
  });
  const discard = useApiMutation<void>({
    mutationFn: () => calls.discard(),
    invalidates: [queryKeys.firmTime.timer()],
    onSuccess: () => setNotice({ key: 'firm.timer.discarded' }),
    onError: failed,
  });
  const busy = [start, pause, resume, stop, discard].some((m) => m.isPending);
  return {
    status: read.isError
      ? ('hidden' as const)
      : read.isPending
        ? ('loading' as const)
        : ('ready' as const),
    timer,
    seconds: timer ? elapsedNow(timer, read.dataUpdatedAt, now) : 0,
    minutes: timer ? minutesOf(elapsedNow(timer, read.dataUpdatedAt, now)) : 0,
    notice,
    busy,
    start: (target: TimerTarget) => start.mutate(target),
    pause: () => pause.mutate(),
    resume: () => resume.mutate(),
    stop: () => stop.mutate(),
    discard: () => discard.mutate(),
  };
}

export type TimerHandle = ReturnType<typeof useTimer>;
