import { attempt } from '../../delegation/api/attempt';
import type { Review } from '../../finish/model/types';

/** The one call of `Api` that sending back needs, so tests can pass a fake. */
export interface Returner {
  sendBack(caseId: string, version: number, note: string): Promise<unknown>;
}

/** Sends the reviewed version back with the reason (in person); a failure is a code to show. */
export async function runSendBack(
  api: Returner,
  review: Review,
  note: string,
): Promise<{ ok: true } | { ok: false; code: string }> {
  const result = await attempt(() =>
    api.sendBack(review.case.id, review.case.version, note.trim()),
  );
  return result.ok ? { ok: true } : result;
}

/** The part of the biometrics adapter that approving needs. */
export interface PersonCheck {
  readonly available: boolean;
  isEnrolled(): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
}

/**
 * "Biometric re-auth before approve" (apps/client/SKILL.md): asks the device when it can; a device without
 * biometrics (the web) goes on, since the server accepts only the client's own session anyway.
 */
export async function confirmInPerson(biometrics: PersonCheck, reason: string): Promise<boolean> {
  if (!biometrics.available || !(await biometrics.isEnrolled())) return true;
  return biometrics.authenticate(reason);
}
