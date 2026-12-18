import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

/** What the BFF forwards from the incoming request to every downstream call it makes while serving it. */
export interface RequestTrace {
  requestId: string;
  /** W3C `traceparent` of the request (the caller's, or one the BFF started), version 00. */
  traceparent: string;
  tracestate?: string;
}

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const ZERO_TRACE = '0'.repeat(32);
const ZERO_SPAN = '0'.repeat(16);
const MAX_TRACESTATE = 512;

const store = new AsyncLocalStorage<RequestTrace>();

/** Runs `fn` (and everything it awaits) with `trace` as the current request's trace. */
export function runWithTrace<T>(trace: RequestTrace, fn: () => T): T {
  return store.run(trace, fn);
}

export function currentTrace(): RequestTrace | undefined {
  return store.getStore();
}

type Random = (bytes: number) => Buffer;

function hex(random: Random, bytes: number): string {
  return random(bytes).toString('hex');
}

/** The caller's `traceparent` when it is valid (version 00, non-zero ids, lower-case hex), else undefined. */
export function incomingTraceparent(
  headers: Record<string, string | string[] | undefined>,
): string | undefined {
  const raw = headers['traceparent'];
  const incoming = typeof raw === 'string' ? raw.trim() : '';
  const match = TRACEPARENT.exec(incoming);
  return match && match[1] !== ZERO_TRACE && match[2] !== ZERO_SPAN ? incoming : undefined;
}

/** The trace of an incoming request: a valid `traceparent` is kept, anything else starts a new trace. */
export function traceOf(
  headers: Record<string, string | string[] | undefined>,
  requestId: string,
  random: Random = randomBytes,
): RequestTrace {
  const incoming = incomingTraceparent(headers);
  if (incoming) {
    const state = headers['tracestate'];
    const tracestate =
      typeof state === 'string' && state.length > 0 && state.length <= MAX_TRACESTATE
        ? state
        : undefined;
    return { requestId, traceparent: incoming, ...(tracestate ? { tracestate } : {}) };
  }
  return { requestId, traceparent: `00-${hex(random, 16)}-${hex(random, 8)}-01` };
}

/**
 * Headers for one downstream attempt: same trace id and flags, a fresh span id, tracestate and request id as received.
 * With tracing on (C20) the attempt's client span gives `spanTraceparent`, so the id the service sees as its parent is
 * the span the BFF exports.
 */
export function outgoingHeaders(
  trace: RequestTrace | undefined,
  random: Random = randomBytes,
  spanTraceparent?: string,
): Record<string, string> {
  if (!trace) return {};
  const match = TRACEPARENT.exec(trace.traceparent);
  const headers: Record<string, string> = { 'x-request-id': trace.requestId };
  if (spanTraceparent) headers['traceparent'] = spanTraceparent;
  else if (match) headers['traceparent'] = `00-${match[1]}-${hex(random, 8)}-${match[3]}`;
  if (trace.tracestate) headers['tracestate'] = trace.tracestate;
  return headers;
}
