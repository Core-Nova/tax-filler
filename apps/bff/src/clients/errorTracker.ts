import type { ErrorEvent, ErrorEventSender } from '../models/errorEvent.js';

/**
 * OP01: a minimal sender of Sentry `store` events to GlitchTip, instead of the `@sentry/node` SDK: the SDK instruments
 * http, fastify and the console by itself, keeps breadcrumbs with URLs, can attach request data and registers its own
 * OpenTelemetry provider next to ours (C20). Here nothing is collected that the reporter did not put into the event.
 */

/** The parts of a DSN (`http(s)://<publicKey>@<host>[:port][/<path>]/<projectId>`) the store call needs. */
export interface ParsedDsn {
  /** `https://host:port/path` without the project id. */
  base: string;
  publicKey: string;
  projectId: string;
}

/** The DSN's parts, or null when it is empty or malformed (the caller then reports nothing). */
export function parseDsn(dsn: string): ParsedDsn | null {
  const trimmed = dsn.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  const projectId = segments.pop();
  const okScheme = url.protocol === 'https:' || url.protocol === 'http:';
  if (!okScheme || !url.username || !projectId || !/^\d+$/.test(projectId)) return null;
  const path = segments.length ? `/${segments.join('/')}` : '';
  return { base: `${url.protocol}//${url.host}${path}`, publicKey: url.username, projectId };
}

/** The store endpoint of a DSN. */
export function storeUrl(dsn: ParsedDsn): string {
  return `${dsn.base}/api/${dsn.projectId}/store/`;
}

export interface StoreSenderOptions {
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/** POSTs one event to the store endpoint; a timeout, a network error or a non-2xx answer drops it (returns false). */
export class HttpStoreSender implements ErrorEventSender {
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly dsn: ParsedDsn,
    private readonly options: StoreSenderOptions,
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async send(event: ErrorEvent): Promise<boolean> {
    try {
      const res = await this.fetchImpl(storeUrl(this.dsn), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sentry-auth': `Sentry sentry_version=7, sentry_client=${event.sdk.name}/${event.sdk.version}, sentry_key=${this.dsn.publicKey}`,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
      await res.body?.cancel().catch(() => undefined);
      return res.ok;
    } catch {
      return false;
    }
  }
}
