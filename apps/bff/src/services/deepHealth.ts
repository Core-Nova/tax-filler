import type { DependencyHealthClient } from '../clients/deepHealth.js';

/**
 * OP19: the answer of `GET /api/v1/health/deep`, kept for [cacheMs] so that probes from several places (and a caller
 * who repeats the request) reach the downstream service at most once per period. Concurrent calls share one check.
 */
export class DeepHealthService {
  private last: { at: number; up: boolean } | undefined;
  private pending: Promise<boolean> | undefined;

  constructor(
    private client: DependencyHealthClient,
    private cacheMs = 5000,
    private now: () => number = Date.now,
  ) {}

  async up(): Promise<boolean> {
    const last = this.last;
    if (last && this.now() - last.at < this.cacheMs) return last.up;
    this.pending ??= this.check();
    return this.pending;
  }

  private async check(): Promise<boolean> {
    try {
      const up = await this.client.up();
      this.last = { at: this.now(), up };
      return up;
    } finally {
      this.pending = undefined;
    }
  }
}
