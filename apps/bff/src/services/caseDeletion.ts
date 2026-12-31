import type { CaseDeletionClient } from '../clients/caseDeletion.js';
import type { Outcome } from '../models/finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/**
 * "Delete this return" (V49). filing-service decides who may (the taxpayer in person), which statuses and whether the
 * case version still holds; the BFF only passes `If-Match` on and keeps the refusals' status and code. A 503
 * `audit_unavailable` stays a 503: nothing was deleted and the person may try again.
 */
export class CaseDeletionService {
  constructor(private filing: CaseDeletionClient) {}

  async remove(token: string, caseId: string, ifMatch?: string): Promise<Outcome<undefined>> {
    const res = await attempt(() => this.filing.remove(token, caseId, ifMatch));
    if (isSuccess(res)) return { ok: true, status: 204, value: undefined };
    if (res.status === 503 && asObject(res.body).code === 'audit_unavailable') {
      return { ok: false, status: 503, code: 'audit_unavailable' };
    }
    return failureOf(res);
  }
}
