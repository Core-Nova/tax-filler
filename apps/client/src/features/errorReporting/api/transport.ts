import { type ParsedDsn, storeUrl } from '../model/dsn';
import type { ClientErrorEvent } from '../model/event';
import type { ErrorEventSender } from '../model/reporter';

export const SEND_TIMEOUT_MS = 2_000;

/**
 * POSTs one event to the DSN's store endpoint. No cookies, no referrer, no redirect; a timeout, a network or CORS
 * error or a non-2xx answer drops the event (false). Nothing is retried.
 */
export class FetchStoreSender implements ErrorEventSender {
  constructor(
    private readonly dsn: ParsedDsn,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly timeoutMs: number = SEND_TIMEOUT_MS,
  ) {}

  async send(event: ClientErrorEvent): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(storeUrl(this.dsn), {
        method: 'POST',
        // text/plain keeps this a simple cross-origin request (no preflight), as the Sentry browser SDK does
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(event),
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
