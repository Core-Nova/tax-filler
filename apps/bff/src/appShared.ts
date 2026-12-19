import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Deps } from './appDeps.js';
import type { Config } from './config.js';
import type { OidcClient } from './oidc.js';
import { problem } from './routes/problem.js';
import { TIMED_OUT, isTimedOutAnswer, isTimeout } from './upstreamErrors.js';
import type { SessionStore } from './session.js';
import type { ErrorReporter } from './services/errorReporting.js';
import type { JurisdictionsService } from './services/jurisdictions.js';
import type { DocumentClient, FilingClient, UpstreamResponse } from './upstream.js';

/** What the parts of the app builder share: the app, its dependencies and the values derived from the config once. */
export interface AppContext {
  app: FastifyInstance;
  deps: Deps;
  config: Config;
  store: SessionStore;
  oidc: OidcClient;
  filing: FilingClient;
  documents: DocumentClient;
  now: () => number;
  cookieName: string;
  cookieOptions: { httpOnly: true; secure: boolean; sameSite: 'lax'; path: string };
  idleSeconds: number;
  maxMs: number;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function destroySession(ctx: AppContext, reply: FastifyReply, id: string | undefined) {
  if (id) await ctx.store.delete(id);
  reply.clearCookie(ctx.cookieName, ctx.cookieOptions);
}

/**
 * OP01: hands an unexpected error to the reporter without waiting: the response never depends on it. Only the route
 * template, the method and the request id go with it (never the URL, headers, cookies, body or user).
 */
export function reportUnexpected(reporter: ErrorReporter, err: unknown, req: FastifyRequest): void {
  try {
    Promise.resolve(
      reporter.report(err, {
        kind: 'request',
        route: req.routeOptions.url ?? 'unmatched',
        method: req.method,
        requestId: req.id,
      }),
    ).catch(() => undefined);
  } catch {
    // a reporter that throws (or rejects, above) changes nothing for the caller and is never an unhandled rejection
  }
}

/** A case answer with the pack's languages in its jurisdiction (CY17); anything else, and any failure, as it was. */
export async function withPackLanguages(
  jurisdictions: JurisdictionsService | undefined,
  req: FastifyRequest,
  res: UpstreamResponse,
): Promise<UpstreamResponse> {
  if (!jurisdictions || !req.auth || res.status < 200 || res.status >= 300) return res;
  return {
    ...res,
    body: await jurisdictions.withLanguages(req.auth.userId, req.auth.token, res.body),
  };
}

/**
 * Passes an internal service's answer on. Client errors keep their status and stable code;
 * anything else becomes a generic upstream error, so internals never reach the browser.
 */
export function relay(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
  if (res.status >= 200 && res.status < 300) return reply.code(res.status).send(res.body);
  if (isTimedOutAnswer(res))
    return problem(req, reply, 504, 'upstream_timeout', 'Please try again');
  if (res.status >= 400 && res.status < 500) {
    const code = (res.body as { code?: string } | undefined)?.code ?? 'request_failed';
    const status = res.status === 401 ? 502 : res.status;
    return problem(req, reply, status, status === 502 ? 'upstream_error' : code, 'Request failed');
  }
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
}

/** An unreachable service is the same as a 502 answer (a timeout as a 504), so callers deal with one shape. */
export async function up(call: Promise<UpstreamResponse>): Promise<UpstreamResponse> {
  try {
    return await call;
  } catch (e) {
    return isTimeout(e) ? { ...TIMED_OUT } : { status: 502, body: undefined };
  }
}

export const isOk = (r: UpstreamResponse) => r.status >= 200 && r.status < 300;

export const ifMatchOf = (req: FastifyRequest) =>
  typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;

export const invalid = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
