/** One address per question: /interview/<questionKey>. Pure helpers, the server decides access. */
import type { Step } from '../../../interview/types';

/** Address of the "all answered" screen; no question key can be this (keys are A1, S2, ...). */
export const DONE_KEY = 'done';

/** Same shape the BFF accepts for `at`. */
const KEY = /^[A-Za-z0-9_]{1,40}$/;

export function isValidRouteKey(key: string | undefined): key is string {
  return typeof key === 'string' && KEY.test(key);
}

export function interviewPath(key: string): string {
  return `/interview/${encodeURIComponent(key)}`;
}

/** The key whose screen the step shows: its question, or DONE_KEY when nothing is left. */
export function displayedKey(step: Pick<Step, 'question'>): string {
  return step.question?.key ?? DONE_KEY;
}

/** Address of the screen a step shows. */
export function pathOf(step: Pick<Step, 'question'>): string {
  return interviewPath(displayedKey(step));
}

/** The `at` to ask the server for when opening an address; none for DONE_KEY or a bad key. */
export function atFor(routeKey: string | undefined): string | undefined {
  return isValidRouteKey(routeKey) && routeKey !== DONE_KEY ? routeKey : undefined;
}

/**
 * Where to send the user when the server's step is not the screen they asked for: the server
 * ignores an `at` that is unknown, not applicable or not reachable yet and answers with the
 * current question, so a mismatch means "redirect to the current question". Null = stay.
 */
export function redirectFor(
  step: Pick<Step, 'question'>,
  routeKey: string | undefined,
): string | null {
  return displayedKey(step) === routeKey ? null : pathOf(step);
}
