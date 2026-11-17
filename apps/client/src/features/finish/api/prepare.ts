import { ApiError } from '../../../api/client';
import { ackRequired } from '../model/review';
import type { PrepareResult, Review } from '../model/types';

/** The one call of `Api` that preparing needs, so tests can pass a fake. */
export interface Preparer {
  prepare(caseId: string, version: number, acknowledged: string[]): Promise<PrepareResult>;
}

export type PrepareOutcome =
  { ok: true; result: PrepareResult } | { ok: false; code: string; codes: string[] };

/**
 * Prepares the reviewed version: sends the ticked codes of the warnings that need one, with the
 * version of the review as If-Match. Failures come back as a code to show, never a throw.
 */
export async function runPrepare(
  api: Preparer,
  review: Review,
  ticked: readonly string[],
): Promise<PrepareOutcome> {
  const acknowledged = ackRequired(review)
    .map((w) => w.code)
    .filter((code) => ticked.includes(code));
  try {
    return {
      ok: true,
      result: await api.prepare(review.case.id, review.case.version, acknowledged),
    };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, code: e.code, codes: e.codes };
    return { ok: false, code: 'generic', codes: [] };
  }
}
