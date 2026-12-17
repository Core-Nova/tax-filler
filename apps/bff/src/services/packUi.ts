import type { PackUiClient } from '../clients/packUi.js';
import type { Outcome } from '../models/finish.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/**
 * The country wording of a pack's screens (CY18): the tax authority's name, the personal number's name, the form
 * numbers. Rule pack text, passed on unchanged; the caller's own token decides whether the country is served to them.
 */
export class PackUiService {
  constructor(private readonly engine: PackUiClient) {}

  async get(token: string, country: string, year: number): Promise<Outcome<unknown>> {
    const res = await attempt(() => this.engine.get(token, country, year));
    return isSuccess(res) ? { ok: true, status: 200, value: res.body } : failureOf(res);
  }
}
