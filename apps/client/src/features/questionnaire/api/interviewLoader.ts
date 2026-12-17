import { type Api, ApiError } from '../../../api/client';
import type { InterviewResponse } from '../../../interview/types';
import { atFor } from '../model/routing';
import { rememberCase, rememberedCase } from '../model/stepMemory';

/** Error code of a failed call, for the screen's error text. */
export function errorCodeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

export function isConflict(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409;
}

/** The person's current case: the one picked on Home or found earlier in the session, else the registry's default. */
async function caseIdFor(api: Api, userId: string): Promise<string> {
  const known = rememberedCase(userId);
  if (known) return known;
  const created = await api.createCase();
  rememberCase(userId, created.id);
  return created.id;
}

/**
 * The step for an address. The server decides: an unknown, not applicable or not yet reachable
 * key comes back as the current question, and the caller redirects to it.
 */
export async function fetchStep(
  api: Api,
  userId: string,
  routeKey: string | undefined,
): Promise<InterviewResponse> {
  return api.interview(await caseIdFor(api, userId), atFor(routeKey));
}

/** Like [fetchStep], asking for the desktop block page (`view=block`). */
export async function fetchBlockStep(
  api: Api,
  userId: string,
  routeKey: string | undefined,
): Promise<InterviewResponse> {
  return api.interview(await caseIdFor(api, userId), atFor(routeKey), 'block');
}
