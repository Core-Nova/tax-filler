import type { FastifyInstance } from 'fastify';
import { type AppContext, destroySession, reportUnexpected, safeEqual } from './appShared.js';
import type { Config } from './config.js';
import { isAdminPath } from './routes/adminGate.js';
import { problem, upstreamFailure } from './routes/problem.js';
import {
  type RenewSession,
  SessionRefreshBusyError,
  type SessionRefresher,
} from './sessionRefresh.js';
import { acceptsBearer } from './bearerPolicy.js';
import { endRequestSpan, startRequestSpan } from './telemetry.js';
import { incomingTraceparent, runWithTrace, traceOf } from './traceContext.js';
import type { ErrorReporter } from './services/errorReporting.js';
import { isDownstreamFailure } from './upstreamErrors.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The route's contract names 413 `file_too_large` and 415 `unsupported_content_type` for its body (AF41). */
    uploadRefusals?: boolean;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Endpoints that work without a session, so there is nothing for a forged request to abuse. */
const ANONYMOUS_POSTS = new Set([
  '/api/v1/auth/register',
  '/api/v1/auth/verify-email',
  '/api/v1/auth/password-reset/requests',
  '/api/v1/auth/password-reset/confirm',
  '/api/v1/auth/client-claims/accept',
  // AC07: the client's link page has no session of its own; the link token, the mailed code and the strict same-site
  // approval cookie are the proof (a person signed in in the same browser must not need their CSRF token here)
  '/api/v1/approval-links/open',
  '/api/v1/approval-links/code',
  '/api/v1/approval-links/verify',
  '/api/v1/approval-links/decision',
  '/api/v1/estimate',
  // AF16: the answer link of a meeting invitation; the signed token in the body is the proof
  '/api/v1/calendar/rsvp',
  // U11: the page of the unsubscribe link in e-mail; the signed token in the body is the proof
  '/api/v1/email/unsubscribe/view',
  '/api/v1/email/unsubscribe',
  // OP03: a page view by route template, signed in or out; it changes nothing but a counter
  '/api/analytics/view',
]);

/** AF56: the sign-up from a firm's public page (`/api/v1/firms/{slug}/sign-up`); anonymous like `/auth/register`. */
const ANONYMOUS_POST_PATTERNS = [/^\/api\/v1\/firms\/[a-z0-9-]{3,48}\/sign-up$/];

const isAnonymousPost = (path: string) =>
  ANONYMOUS_POSTS.has(path) || ANONYMOUS_POST_PATTERNS.some((pattern) => pattern.test(path));

/** What the authentication hook needs besides the context: the session refresher and the token checks. */
export interface AuthParts {
  refresher: SessionRefresher;
  renewTokens: RenewSession;
  bearerAllowed: ReadonlySet<string>;
}

/**
 * every downstream call made while serving this request carries its trace headers and request id; with tracing on
 * (C20, src/telemetry.ts) the request's span is the parent of the calls' spans
 */
export function registerTraceHooks(app: FastifyInstance): void {
  app.addHook('onRequest', (req, _reply, done) => {
    const trace = traceOf(req.headers, req.id);
    const traceparent = startRequestSpan(req, incomingTraceparent(req.headers));
    runWithTrace(traceparent ? { ...trace, traceparent } : trace, done);
  });
  app.addHook('onResponse', (req, reply, done) => {
    endRequestSpan(req, reply.statusCode);
    done();
  });
}

/**
 * In development the web app is served from another port, so the browser needs explicit
 * permission to call this API with the cookie. Only the configured app origin is allowed;
 * behind the gateway both share one origin and this never triggers.
 */
export function registerCorsHook(app: FastifyInstance, config: Config): void {
  const appOrigin = new URL(config.APP_URL).origin;
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    // the admin API has its own origin rule (routes/adminGate.ts)
    if (origin !== appOrigin || isAdminPath(req.url)) return;
    reply.header('access-control-allow-origin', appOrigin);
    reply.header('access-control-allow-credentials', 'true');
    reply.header('vary', 'Origin');
    // the web app reads the file name of a download (the data export) and the wait after a 429/503
    // ...and a firm record's version and new address (ETag, Location)
    reply.header(
      'access-control-expose-headers',
      'content-disposition,retry-after,etag,location,x-export-short',
    );
    if (req.method === 'OPTIONS') {
      reply.header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE');
      reply.header(
        'access-control-allow-headers',
        'content-type,x-csrf-token,x-request-id,if-match,idempotency-key,x-client-version,x-client-platform',
      );
      reply.header('access-control-max-age', '600');
      return reply.code(204).send();
    }
  });
}

export function registerOnSendHook(app: FastifyInstance): void {
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    // routes that opt into caching (page images) set their own value first
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });
}

/** Authenticate: a bearer token (mobile app) or the session cookie (browser). */
export function registerAuthHook(ctx: AppContext, parts: AuthParts): void {
  const { app, oidc, store, now, cookieName, cookieOptions, idleSeconds, maxMs } = ctx;
  const { refresher, renewTokens, bearerAllowed } = parts;
  app.addHook('preHandler', async (req, reply) => {
    // the admin API authenticates with its own cookie and session (routes/adminAuth.ts)
    if (isAdminPath(req.url)) return;
    const header = req.headers.authorization;
    if (header?.toLowerCase().startsWith('bearer ')) {
      try {
        const token = header.slice(7).trim();
        const identity = await oidc.verifyAccessToken(token);
        // only the phone app's own tokens (G10, bearerPolicy.ts)
        if (!acceptsBearer(identity, bearerAllowed)) throw new Error('bearer client not accepted');
        req.auth = { ...identity, via: 'bearer', token };
      } catch {
        return problem(req, reply, 401, 'invalid_token', 'Sign in required');
      }
      return;
    }

    const id = req.cookies[cookieName];
    if (!id) return;
    const stored = await store.get(id);
    if (!stored) {
      reply.clearCookie(cookieName, cookieOptions);
      return;
    }
    // continue with the refresher's session: the one read above may carry a rotated-away token
    const session =
      now() - stored.createdAt > maxMs
        ? undefined
        : await refresher.ensureFresh(stored, renewTokens);
    if (!session) {
      await destroySession(ctx, reply, id);
      return;
    }
    session.lastSeenAt = now();
    // activity only: tokens are written by the refresher alone (a stale copy must never be saved)
    await store.touch(session.id, session.lastSeenAt, idleSeconds);
    req.auth = {
      userId: session.userId,
      roles: session.roles,
      via: 'cookie',
      token: session.accessToken,
      session,
    };

    // Cross-site request forgery: a changing request made with the cookie must also carry the
    // per-session token in a header, which another site cannot read or set.
    const path = req.url.split('?')[0] ?? '';
    if (!SAFE_METHODS.has(req.method) && !isAnonymousPost(path)) {
      const sent = req.headers['x-csrf-token'];
      if (typeof sent !== 'string' || !safeEqual(sent, session.csrfToken)) {
        return problem(req, reply, 403, 'csrf_token_invalid', 'Request could not be verified');
      }
    }
  });
}

export function registerErrorHandlers(app: FastifyInstance, errorReporter: ErrorReporter): void {
  app.setNotFoundHandler((req, reply) => problem(req, reply, 404, 'not_found', 'Not found'));
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof SessionRefreshBusyError) {
      // the session is alive, another replica is renewing it: the client may simply retry
      reply.header('retry-after', '1');
      return problem(req, reply, 503, 'session_refresh_busy', 'Please try again');
    }
    // a downstream call that was not caught by its route: the BFF is fine, the service did not answer
    if (isDownstreamFailure(err)) return upstreamFailure(req, reply, err);
    const status = (err as { statusCode?: number }).statusCode;
    // AF41: only a route that names these answers in its contract (the journal upload) gets them; every other route
    // answers a body past the limit or of an unread type as it always did: the same status, `malformed_request`
    if (req.routeOptions.config.uploadRefusals === true && (status === 413 || status === 415)) {
      return status === 413
        ? problem(req, reply, 413, 'file_too_large', 'The file is too large')
        : problem(req, reply, 415, 'unsupported_content_type', 'The file type is not supported');
    }
    if (status && status >= 400 && status < 500) {
      return problem(req, reply, status, 'malformed_request', 'The request could not be read');
    }
    req.log.error({ err: (err as Error).message }, 'unexpected error');
    reportUnexpected(errorReporter, err, req);
    return problem(req, reply, 500, 'internal_error', 'Something went wrong');
  });
}
