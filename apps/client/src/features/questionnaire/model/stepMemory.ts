/**
 * Short-lived, in-memory hand-offs between question addresses, so moving to the next question
 * does not flash a spinner. Nothing is persisted and nothing here is a source of truth: a reload
 * or a deep link always asks the server.
 */
import type { InterviewResponse } from '../../../interview/types';
import { displayedKey } from './routing';

let known: { userId: string; caseId: string } | undefined;
/** The return the person picked on Home (CY18); the other screens work on it instead of the default one. */
let chosen: { userId: string; caseId: string } | undefined;
let handoff: InterviewResponse | undefined;
/** Questions whose section-done screen the person has already seen in this session. */
const sectionsSeen = new Set<string>();
/** First question seen in each block of a case, so a done stage in the stage list can be opened. */
const blockEntries = new Map<string, string>();

/** The case id found earlier in this session for this user. */
export function rememberedCase(userId: string): string | undefined {
  return known?.userId === userId ? known.caseId : undefined;
}

export function rememberCase(userId: string, caseId: string): void {
  known = { userId, caseId };
}

/** Makes a return the one the interview, documents and review work on, until sign-out or another choice. */
export function chooseCase(userId: string, caseId: string): void {
  chosen = { userId, caseId };
  known = { userId, caseId };
  handoff = undefined;
}

/** The return the person picked on Home, when they picked one. */
export function chosenCase(userId: string | undefined): string | undefined {
  return userId && chosen?.userId === userId ? chosen.caseId : undefined;
}

/** Goes back to the default return: what "Continue" on Home means when no row was picked. */
export function unchooseCase(): void {
  chosen = undefined;
  known = undefined;
  handoff = undefined;
}

/** Forgets what is remembered about one return (it was deleted). */
export function dropCase(caseId: string): void {
  if (known?.caseId === caseId) known = undefined;
  if (chosen?.caseId === caseId) chosen = undefined;
  if (handoff?.case.id === caseId) handoff = undefined;
  for (const key of [...blockEntries.keys()]) {
    if (key.startsWith(caseId)) blockEntries.delete(key);
  }
}

export function forgetCase(): void {
  known = undefined;
  chosen = undefined;
  handoff = undefined;
  sectionsSeen.clear();
  blockEntries.clear();
}

/** Notes the first question seen in a block of a case (a block key and a question key, no answers). */
export function rememberBlockEntry(caseId: string, blockKey: string, questionKey: string): void {
  const id = `${caseId}:${blockKey}`;
  if (!blockEntries.has(id)) blockEntries.set(id, questionKey);
}

export const blockEntryOf = (caseId: string, blockKey: string): string | undefined =>
  blockEntries.get(`${caseId}:${blockKey}`);

export const sectionSeen = (questionKey: string): boolean => sectionsSeen.has(questionKey);
export const markSectionSeen = (questionKey: string): void => {
  sectionsSeen.add(questionKey);
};

/** Keeps the server's latest answer for the next screen to pick up. */
export function putHandoff(response: InterviewResponse): void {
  handoff = response;
}

/** Looks at the kept answer without taking it: lets the first render of the next question already show it. */
export function peekHandoff(routeKey: string | undefined): InterviewResponse | undefined {
  return handoff && displayedKey(handoff.step) === routeKey ? handoff : undefined;
}

/** The kept answer when it is for this address, once; otherwise nothing. */
export function takeHandoff(routeKey: string | undefined): InterviewResponse | undefined {
  const mine = handoff && displayedKey(handoff.step) === routeKey ? handoff : undefined;
  handoff = undefined;
  return mine;
}
