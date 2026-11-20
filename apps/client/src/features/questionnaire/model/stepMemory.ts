/**
 * Short-lived, in-memory hand-offs between question addresses, so moving to the next question
 * does not flash a spinner. Nothing is persisted and nothing here is a source of truth: a reload
 * or a deep link always asks the server.
 */
import type { InterviewResponse } from '../../../interview/types';
import { displayedKey } from './routing';

let known: { userId: string; caseId: string } | undefined;
let handoff: InterviewResponse | undefined;
/** Questions whose section-done screen the person has already seen in this session. */
const sectionsSeen = new Set<string>();

/** The case id found earlier in this session for this user. */
export function rememberedCase(userId: string): string | undefined {
  return known?.userId === userId ? known.caseId : undefined;
}

export function rememberCase(userId: string, caseId: string): void {
  known = { userId, caseId };
}

export function forgetCase(): void {
  known = undefined;
  handoff = undefined;
  sectionsSeen.clear();
}

export const sectionSeen = (questionKey: string): boolean => sectionsSeen.has(questionKey);
export const markSectionSeen = (questionKey: string): void => {
  sectionsSeen.add(questionKey);
};

/** Keeps the server's latest answer for the next screen to pick up. */
export function putHandoff(response: InterviewResponse): void {
  handoff = response;
}

/** The kept answer when it is for this address, once; otherwise nothing. */
export function takeHandoff(routeKey: string | undefined): InterviewResponse | undefined {
  const mine = handoff && displayedKey(handoff.step) === routeKey ? handoff : undefined;
  handoff = undefined;
  return mine;
}
