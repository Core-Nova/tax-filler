import type { WorkApi } from '@taxfiller/api-types';

export type TimerState = WorkApi.components['schemas']['TimerState'];
export type RunningTimer = WorkApi.components['schemas']['Timer'];
export type TimeSettings = WorkApi.components['schemas']['TimeSettings'];

/** What a timer is on: a job or a task, or neither (time of the firm itself). */
export interface TimerTarget {
  jobId?: string;
  taskId?: string;
}

/** The steps the firm may round a timer's time to, in minutes (1: no rounding). */
export const ROUNDING_STEPS = [1, 5, 6, 10, 15, 30, 60] as const;
export const ROUNDING_MODES = ['up', 'nearest'] as const;

/** Whether [timer] is on [target]: the same job and the same task (a missing one is the same as a missing one). */
export function isOn(timer: RunningTimer, target: TimerTarget): boolean {
  return (
    (timer.jobId ?? null) === (target.jobId ?? null) &&
    (timer.taskId ?? null) === (target.taskId ?? null)
  );
}

/** Seconds on the timer at [now]: what the server counted when it was read, plus the time since while it runs. */
export function elapsedNow(timer: RunningTimer, readAt: number, now: number): number {
  if (timer.paused) return timer.elapsedSeconds;
  return timer.elapsedSeconds + Math.max(0, Math.floor((now - readAt) / 1000));
}

const two = (n: number) => String(n).padStart(2, '0');

/** `5:03` under an hour, `1:05:03` from an hour: what a clock face shows. */
export function clockText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Whole minutes, for a spoken or short text (a timer under a minute is 0). */
export function minutesOf(seconds: number): number {
  return Math.floor(Math.max(0, seconds) / 60);
}

/**
 * A rate as a person types it: `80`, `80,5` or `80.50`. Empty is `null` (no rate), anything else that is not a number
 * from 0 to 10 000 with at most two places is `'invalid'`.
 */
export function parseRate(text: string): number | null | 'invalid' {
  const value = text.trim().replace(',', '.');
  if (value === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return 'invalid';
  const rate = Number(value);
  return rate >= 0 && rate <= 10000 ? rate : 'invalid';
}

/** The copy key of a refusal: the service's problem `code` (`record_locked`, `no_timer`, ...), else a generic text. */
export function timerProblemKey(code: string | undefined): string {
  const known = [
    'record_locked',
    'no_timer',
    'not_found',
    'permission_missing',
    'validation_failed',
  ];
  return `firm.timer.error.${code && known.includes(code) ? code : 'generic'}`;
}
