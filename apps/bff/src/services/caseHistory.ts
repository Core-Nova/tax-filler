import type { CaseHistoryClient } from '../clients/caseHistory.js';
import type { Outcome } from '../models/finish.js';
import type { Restore } from '../schemas/caseHistory.js';
import type { UpstreamResponse } from '../upstream.js';
import { attempt, passThrough } from './upstreamOutcome.js';

/**
 * History, compare and restore of a case (PV19). filing-service decides who may see or restore what; the BFF checks
 * the shape and relays the answer. Nothing here is logged: comparisons carry answers and form-row amounts.
 */
export class CaseHistoryService {
  constructor(private filing: CaseHistoryClient) {}

  history(token: string, caseId: string): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.history(token, caseId));
  }

  compare(token: string, caseId: string, from: number, to: number): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.compare(token, caseId, from, to));
  }

  restore(
    token: string,
    caseId: string,
    body: Restore,
    ifMatch?: string,
  ): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.restore(token, caseId, body, ifMatch));
  }

  private async run(call: () => Promise<UpstreamResponse>) {
    return passThrough(await attempt(call));
  }
}
