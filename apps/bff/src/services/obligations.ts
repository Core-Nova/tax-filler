import type { ObligationsClient, PackAddress } from '../clients/obligations.js';
import type { Outcome } from '../models/finish.js';
import type { ObligationsRequest } from '../schemas/obligations.js';
import type { UpstreamResponse } from '../upstream.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

const outcomeOf = (res: UpstreamResponse): Outcome<unknown> =>
  isSuccess(res) ? { ok: true, status: 200, value: res.body } : failureOf(res);

/**
 * "My obligations" (TX20): the questions of the short profile and what the answers mean, both tax-engine's. The answers
 * are personal: they are passed on, never kept and never logged (this class has no logger and no store).
 */
export class ObligationsService {
  constructor(private readonly engine: ObligationsClient) {}

  async questions(token: string, pack: PackAddress): Promise<Outcome<unknown>> {
    return outcomeOf(await attempt(() => this.engine.questions(token, pack)));
  }

  async obligations(
    token: string,
    pack: PackAddress,
    body: ObligationsRequest,
  ): Promise<Outcome<unknown>> {
    return outcomeOf(await attempt(() => this.engine.obligations(token, pack, body)));
  }
}
