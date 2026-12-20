import { downstreamFetch } from './downstream.js';

/** Whether one downstream service is up, its database included. An interface so tests can fake it. */
export interface DependencyHealthClient {
  up(): Promise<boolean>;
}

/**
 * OP19: reads a Spring service's `GET /actuator/health` (no token; the aggregate includes the `db` indicator, so a
 * database the service cannot reach makes it `DOWN`). Only the overall `status` is read; anything but a 200 with
 * `UP` counts as down.
 */
export class HttpDependencyHealthClient implements DependencyHealthClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 2000,
  ) {}

  async up(): Promise<boolean> {
    try {
      const res = await downstreamFetch(
        new URL('/actuator/health', this.baseUrl),
        { headers: { accept: 'application/json' } },
        { timeoutMs: this.timeoutMs, retry: false },
      );
      if (res.status !== 200) return false;
      const body = (await res.json()) as { status?: unknown };
      return body.status === 'UP';
    } catch {
      return false;
    }
  }
}
