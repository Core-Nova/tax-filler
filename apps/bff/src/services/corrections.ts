import type { CorrectionsClient } from '../clients/corrections.js';
import { type CaseSummary, type Outcome, ok } from '../models/finish.js';
import { toCase } from './finish.js';
import { attempt, failureOf, isSuccess, passThrough } from './upstreamOutcome.js';

/**
 * Corrective returns (PV20). filing-service decides who may start one and whether the return can be corrected
 * (`case_not_filed`, `correction_already_open`, `not_latest_return` are relayed); the BFF shapes the new case and
 * relays the correction state. The deadline phase is rule pack data from filing-service, never computed here.
 */
export class CorrectionService {
  constructor(private filing: CorrectionsClient) {}

  async start(token: string, caseId: string): Promise<Outcome<CaseSummary>> {
    const res = await attempt(() => this.filing.start(token, caseId));
    if (!isSuccess(res)) return failureOf(res);
    const theCase = toCase(res.body);
    return theCase ? ok(theCase, 201) : failureOf({ status: 502, body: undefined });
  }

  async state(token: string, caseId: string): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.filing.state(token, caseId)));
  }
}
