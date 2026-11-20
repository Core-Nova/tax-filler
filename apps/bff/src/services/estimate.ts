import type { EstimateClient } from '../clients/estimate.js';
import type { RateLimiter } from '../rateLimit.js';
import type { Outcome } from '../models/finish.js';
import type { EstimateRequest } from '../schemas/estimate.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

export interface EstimateLimits {
  limit: number;
  windowSeconds: number;
}

/**
 * The anonymous quick estimate. It limits calls per client address, passes the validated numbers
 * to tax-engine and passes the answer back. It calculates nothing, stores nothing and never logs
 * the numbers (this class has no logger).
 */
export class EstimateService {
  constructor(
    private engine: EstimateClient,
    private limiter: RateLimiter,
    private limits: EstimateLimits,
  ) {}

  /** True when this address may ask again now. A limiter that fails lets the call through. */
  async allowed(address: string): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
    try {
      const v = await this.limiter.hit(
        'estimate',
        address,
        this.limits.limit,
        this.limits.windowSeconds,
      );
      return v.allowed ? { ok: true } : { ok: false, retryAfterSeconds: v.retryAfterSeconds };
    } catch {
      return { ok: true };
    }
  }

  async estimate(body: EstimateRequest): Promise<Outcome<unknown>> {
    const res = await attempt(() => this.engine.estimate(body));
    return isSuccess(res) ? { ok: true, status: res.status, value: res.body } : failureOf(res);
  }
}
