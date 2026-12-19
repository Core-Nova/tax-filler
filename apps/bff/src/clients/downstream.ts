import {
  DownstreamNetworkError,
  DownstreamTimeoutError,
  isDownstreamFailure,
  isTimeout,
} from '../upstreamErrors.js';
import { RetryBudget } from './retryBudget.js';
import { currentTrace, outgoingHeaders } from '../traceContext.js';
import { telemetry } from '../telemetry.js';
import { downstreamOutcome, metrics } from '../metrics.js';

/** Limits of one downstream call. `totalTimeoutMs` is the deadline of the whole call, retries included. */
export interface DownstreamPolicy {
  /** Until the response headers arrive (connect, TLS and the service's first answer). */
  connectTimeoutMs: number;
  totalTimeoutMs: number;
  /** Tries including the first; 1 turns retries off. */
  maxAttempts: number;
  retryBaseMs: number;
  retryMaxMs: number;
  /** A `Retry-After` longer than this is not waited for: the answer is returned as it is. */
  retryAfterCapMs: number;
}

export { DownstreamNetworkError, DownstreamTimeoutError, isDownstreamFailure, isTimeout };

export const DEFAULT_POLICY: DownstreamPolicy = {
  connectTimeoutMs: 1000,
  totalTimeoutMs: 4000,
  maxAttempts: 3,
  retryBaseMs: 100,
  retryMaxMs: 1000,
  retryAfterCapMs: 2000,
};

/** One service: the name used in logs, and the limits that differ from the defaults (operator configuration). */
export interface DownstreamService {
  name: string;
  policy?: Partial<DownstreamPolicy>;
}

export interface DownstreamCallOptions {
  /** Deadline of this call; the service's configured limit wins over it, the default applies without either. */
  timeoutMs?: number;
  connectTimeoutMs?: number;
  /** Overrides the idempotency rule (GET, HEAD, PUT, DELETE, or an `Idempotency-Key` header). */
  retry?: boolean;
}

export type DownstreamInit = Omit<RequestInit, 'signal' | 'headers'> & {
  headers?: Record<string, string>;
};

export interface DownstreamDeps {
  policy?: Partial<DownstreamPolicy>;
  /** Services by origin (`http://localhost:8084`). */
  services?: Record<string, DownstreamService>;
  fetchFn?: typeof fetch;
  /** Uniform in [0, 1); injected by tests. */
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  budgetRatio?: number;
  /** Receives service, method, attempt, reason and delay: never an address, header or body. */
  log?: (entry: Record<string, unknown>) => void;
}

const IDEMPOTENT = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);
const RETRY_STATUS = new Set([429, 502, 503, 504]);

function isIdempotent(method: string, headers: Record<string, string>): boolean {
  if (IDEMPOTENT.has(method)) return true;
  return Object.keys(headers).some((h) => h.toLowerCase() === 'idempotency-key');
}

/** `Retry-After` as milliseconds: delta seconds or an HTTP date; undefined when absent or unreadable. */
export function retryAfterMs(value: string | null, nowMs: number): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}

interface Attempt {
  response?: Response;
  error?: DownstreamTimeoutError | DownstreamNetworkError;
}

/**
 * Every call to another service goes through here: a deadline per call, retries with exponential backoff and full
 * jitter (only idempotent calls, only for network errors, timeouts before the deadline and 429/502/503/504, never for
 * other 4xx), a retry budget per service, and the request's W3C trace headers and request id on every attempt. The
 * caller's `Authorization` and other headers are passed through as given.
 */
export class DownstreamCaller {
  private readonly policy: DownstreamPolicy;
  private readonly services: Record<string, DownstreamService>;
  private readonly budgets = new Map<string, RetryBudget>();
  private readonly fetchFn: typeof fetch;
  private readonly random: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly budgetRatio: number;
  private readonly log: (entry: Record<string, unknown>) => void;

  constructor(deps: DownstreamDeps = {}) {
    this.policy = { ...DEFAULT_POLICY, ...deps.policy };
    this.services = deps.services ?? {};
    this.fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));
    this.random = deps.random ?? Math.random;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = deps.now ?? Date.now;
    this.budgetRatio = deps.budgetRatio ?? 0.1;
    this.log = deps.log ?? (() => undefined);
  }

  /** `fetch` with the limits above. Resolves with the last response (also a 5xx); throws a Downstream error otherwise. */
  async fetch(
    url: string | URL,
    init: DownstreamInit = {},
    options: DownstreamCallOptions = {},
  ): Promise<Response> {
    const target = new URL(url);
    const service = this.services[target.origin] ?? { name: 'downstream' };
    const policy = this.resolve(service, options);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = init.headers ?? {};
    const canRetry = (options.retry ?? isIdempotent(method, headers)) && policy.maxAttempts > 1;
    const budget = this.budgetFor(target.origin);
    budget.recordRequest();
    const started = this.now();

    for (let attempt = 1; ; attempt++) {
      const remaining = policy.totalTimeoutMs - (this.now() - started);
      const result = await this.once(service.name, target, { ...init, headers }, policy, remaining);
      const delay =
        canRetry && attempt < policy.maxAttempts
          ? this.retryDelay(result, attempt, policy)
          : undefined;
      const fits = delay !== undefined && delay < policy.totalTimeoutMs - (this.now() - started);
      if (delay === undefined || !fits || !budget.tryWithdraw()) return this.finish(result);
      this.log({
        msg: 'downstream retry',
        service: service.name,
        method,
        attempt,
        reason: result.error ? result.error.name : result.response?.status,
        delayMs: Math.round(delay),
      });
      await result.response?.body?.cancel().catch(() => undefined);
      await this.sleep(delay);
    }
  }

  private resolve(service: DownstreamService, options: DownstreamCallOptions): DownstreamPolicy {
    const own = service.policy ?? {};
    return {
      ...this.policy,
      ...(options.timeoutMs !== undefined ? { totalTimeoutMs: options.timeoutMs } : {}),
      ...(options.connectTimeoutMs !== undefined
        ? { connectTimeoutMs: options.connectTimeoutMs }
        : {}),
      ...own,
    };
  }

  private budgetFor(origin: string): RetryBudget {
    let budget = this.budgets.get(origin);
    if (!budget) {
      budget = new RetryBudget(this.budgetRatio);
      this.budgets.set(origin, budget);
    }
    return budget;
  }

  private finish(result: Attempt): Response {
    if (result.response) return result.response;
    throw result.error;
  }

  /** The wait before the next try, or undefined when this outcome is not retried. */
  private retryDelay(
    result: Attempt,
    attempt: number,
    policy: DownstreamPolicy,
  ): number | undefined {
    if (result.error) {
      // a total timeout used up the deadline anyway; a connect timeout may still fit a retry
      return this.backoff(attempt, policy);
    }
    const res = result.response;
    if (!res || !RETRY_STATUS.has(res.status)) return undefined;
    const asked = retryAfterMs(res.headers.get('retry-after'), this.now());
    if (asked === undefined) return this.backoff(attempt, policy);
    return asked > policy.retryAfterCapMs
      ? undefined
      : Math.max(asked, this.backoff(attempt, policy));
  }

  /** Full jitter: uniform between 0 and min(max, base * 2^(attempt - 1)). */
  private backoff(attempt: number, policy: DownstreamPolicy): number {
    const ceiling = Math.min(policy.retryMaxMs, policy.retryBaseMs * 2 ** (attempt - 1));
    return this.random() * ceiling;
  }

  private async once(
    name: string,
    target: URL,
    init: DownstreamInit & { headers: Record<string, string> },
    policy: DownstreamPolicy,
    remainingMs: number,
  ): Promise<Attempt> {
    const total = AbortSignal.timeout(Math.max(1, remainingMs));
    const connect = new AbortController();
    const timer = setTimeout(() => connect.abort(), Math.min(policy.connectTimeoutMs, remainingMs));
    const trace = currentTrace();
    // C20: one client span per attempt when tracing is on; its id is the parent the service sees
    const span = telemetry().clientSpan(
      name,
      (init.method ?? 'GET').toUpperCase(),
      target,
      trace?.traceparent,
    );
    const headers = { ...outgoingHeaders(trace, undefined, span?.traceparent), ...init.headers };
    const began = performance.now();
    const result = await this.attempt(name, target, { ...init, headers }, total, connect.signal);
    clearTimeout(timer);
    // OP01: seconds, service name and outcome only (never the address, a header or a body)
    metrics().downstream(
      name,
      downstreamOutcome(result.response?.status, result.error?.name),
      (performance.now() - began) / 1000,
    );
    span?.end(result.response ? { status: result.response.status } : { error: result.error?.name });
    return result;
  }

  private async attempt(
    name: string,
    target: URL,
    init: DownstreamInit,
    total: AbortSignal,
    connect: AbortSignal,
  ): Promise<Attempt> {
    try {
      const response = await this.fetchFn(target, {
        ...init,
        signal: AbortSignal.any([total, connect]),
      });
      return { response };
    } catch {
      if (connect.aborted) return { error: new DownstreamTimeoutError(name, 'connect') };
      if (total.aborted) return { error: new DownstreamTimeoutError(name, 'total') };
      return { error: new DownstreamNetworkError(name) };
    }
  }
}

/** The process-wide caller; `server.ts` configures it from the environment, tests build their own. */
let shared = new DownstreamCaller();

export function configureDownstream(deps: DownstreamDeps): void {
  shared = new DownstreamCaller(deps);
}

/** The one way to call another service. */
export function downstreamFetch(
  url: string | URL,
  init?: DownstreamInit,
  options?: DownstreamCallOptions,
): Promise<Response> {
  return shared.fetch(url, init, options);
}
