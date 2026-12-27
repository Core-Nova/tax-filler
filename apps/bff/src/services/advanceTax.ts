import type { AdvanceTaxClient } from '../clients/advanceTax.js';
import type { PackAddress } from '../clients/obligations.js';
import type { Outcome } from '../models/finish.js';
import type { AdvanceTaxRequest } from '../schemas/advanceTax.js';
import { attempt, passThrough } from './upstreamOutcome.js';

/**
 * The quarterly advance tax of a person (TX23): what its form asks and the computation, both tax-engine's. The amounts are
 * personal: they are passed on, never kept and never logged (this class has no logger and no store).
 */
export class AdvanceTaxService {
  constructor(private readonly engine: AdvanceTaxClient) {}

  async layout(token: string, pack: PackAddress): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.engine.layout(token, pack)));
  }

  async compute(
    token: string,
    pack: PackAddress,
    body: AdvanceTaxRequest,
  ): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.engine.compute(token, pack, body)));
  }
}
