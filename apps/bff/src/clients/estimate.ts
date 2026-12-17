import { downstreamFetch } from './downstream.js';
import type { UpstreamResponse } from '../upstream.js';

/** The one public call to tax-engine: no token, nothing stored. An interface so tests can fake it. */
export interface EstimateClient {
  estimate(body: unknown): Promise<UpstreamResponse>;
}

export class HttpEstimateClient implements EstimateClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  async estimate(body: unknown): Promise<UpstreamResponse> {
    // a pure calculation: safe to repeat, so it is retried although it is a POST
    const res = await downstreamFetch(
      new URL('/v1/estimate', this.baseUrl),
      {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      { timeoutMs: this.timeoutMs, retry: true },
    );
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    return { status: res.status, body: parsed };
  }
}
