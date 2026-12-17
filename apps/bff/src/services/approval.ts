import type { FinishFilingClient } from '../clients/finishFiling.js';
import { type CaseSummary, type Outcome, ok } from '../models/finish.js';
import { type Principal, toCase } from './finish.js';
import { versionOf } from './prepare.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** The status each approval step asks filing-service for (contracts/openapi/filing.yaml, transitions). */
const TARGET = {
  sendToClient: 'awaiting_client_approval',
  approve: 'approved',
  sendBack: 'in_progress',
  markFiled: 'filed',
} as const;

export type ApprovalStep = keyof typeof TARGET;

/**
 * Client approval (PV11): the accountant, acting for the client, sends a complete return to the client; the client in
 * person approves it or sends it back with a note. filing-service decides who may (a delegate asking to approve gets
 * 403 `owner_in_person_required`); the BFF only checks the version and relays the answer. PV20: the taxpayer in person
 * marks a prepared or approved return filed (`markFiled`) once they filed it with the NRA.
 */
export class ApprovalService {
  constructor(private filing: FinishFilingClient) {}

  async step(
    p: Principal,
    caseId: string,
    step: ApprovalStep,
    ifMatch: string | undefined,
    note?: string,
  ): Promise<Outcome<CaseSummary>> {
    const version = versionOf(ifMatch);
    if (version === null) return { ok: false, status: 400, code: 'validation_failed' };
    const res = await attempt(() =>
      this.filing.transition(p.token, caseId, TARGET[step], `"${version}"`, note),
    );
    if (!isSuccess(res)) return failureOf(res);
    const body = asObject(res.body);
    const theCase = toCase(body.case) ?? toCase(body);
    return theCase ? ok(theCase) : failureOf({ status: 502, body: undefined });
  }
}
