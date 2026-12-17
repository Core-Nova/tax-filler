/** Failures to get any answer from another service (clients/downstream.ts raises them; routes map them to 502/504). */

/** The service did not answer within its deadline. */
export class DownstreamTimeoutError extends Error {
  override name = 'DownstreamTimeoutError';
  constructor(
    readonly service: string,
    readonly phase: 'connect' | 'total',
  ) {
    super(`${service} did not answer (${phase} timeout)`);
  }
}

/** The connection failed (refused, reset, DNS). The message holds no address or payload. */
export class DownstreamNetworkError extends Error {
  override name = 'DownstreamNetworkError';
  constructor(readonly service: string) {
    super(`${service} is unreachable`);
  }
}

/** True for our timeout and for the timeout/abort errors `fetch` raises while a body is read after the deadline. */
export function isTimeout(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name;
  return e instanceof DownstreamTimeoutError || name === 'TimeoutError' || name === 'AbortError';
}

/** True for any failure to get an answer from a service. */
export function isDownstreamFailure(e: unknown): boolean {
  return isTimeout(e) || e instanceof DownstreamNetworkError;
}
