import { timingSafeEqual } from 'node:crypto';
import cookie from '@fastify/cookie';
import { incomingTraceparent, runWithTrace, traceOf } from './traceContext.js';
import { endRequestSpan, startRequestSpan } from './telemetry.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type Config, sessionCookieName } from './config.js';
import type { BuildInfo } from './models/version.js';
import { consentChannel } from './models/account.js';
import { type OidcClient, newPkce } from './oidc.js';
import { type Session, type SessionStore, endSessionsOf, randomId } from './session.js';
import {
  type SessionRefresher,
  SessionRefreshBusyError,
  SingleFlightSessionRefresher,
  oidcRenewer,
  sessionRenewer,
} from './sessionRefresh.js';
import { type AdminDeps, registerAdminRoutes } from './routes/admin.js';
import { isDownstreamFailure } from './upstreamErrors.js';
import { upstreamFailure } from './routes/problem.js';
import { isAdminPath } from './routes/adminGate.js';
import { registerVersionRoute } from './routes/version.js';
import { registerMetricsRoute } from './routes/metrics.js';
import { registerCaseHistoryRoutes } from './routes/caseHistory.js';
import { registerCorrectionRoutes } from './routes/corrections.js';
import { registerDocumentRequestRoutes } from './routes/documentRequests.js';
import type { CaseHistoryService } from './services/caseHistory.js';
import type { CorrectionService } from './services/corrections.js';
import type { DocumentRequestService } from './services/documentRequests.js';
import { type FinishDeps, registerFinishRoutes } from './routes/finish.js';
import { type AccountDeps, registerAccountRoutes } from './routes/account.js';
import { registerAccountantProfileRoutes } from './routes/accountantProfile.js';
import type { AccountantProfileService } from './services/accountants.js';
import { type DelegationDeps, registerDelegationRoutes } from './routes/delegation.js';
import { registerAccountNotificationRoutes } from './routes/notificationRoutes.js';
import type { RecordProxy } from './services/records.js';
import { type FirmDeps, registerFirmRoutes } from './routes/firm.js';
import { type FirmInviteDeps, registerFirmInviteRoutes } from './routes/firmInvite.js';
import { type PortalInviteDeps, registerPortalInviteRoutes } from './routes/portalInvite.js';
import { type WorkspaceDeps, registerWorkspaceRoutes } from './routes/workspaces.js';
import {
  type AccountantWorkspaceDeps,
  registerAccountantWorkspaceRoutes,
} from './routes/accountantWorkspaces.js';
import { type ApprovalLinkDeps, registerApprovalLinkRoutes } from './routes/approvalLinks.js';
import { registerCalendarLinkRoute } from './routes/calendar.js';
import { type HandoffDeps, registerHandoffRoutes } from './routes/handoff.js';
import { registerPortalRoutes } from './routes/portal.js';
import type { PortalLiveDeps } from './routes/portalChat.js';
import { registerPublicBrandingRoute } from './routes/portalBranding.js';
import { registerEstimateRoutes } from './routes/estimate.js';
import { registerLegalRoutes } from './routes/legal.js';
import type { LegalService } from './services/legal.js';
import { registerHelpSupportRoutes } from './routes/helpSupport.js';
import type { HelpSupportService } from './services/helpSupport.js';
import { registerJurisdictionRoutes } from './routes/jurisdictions.js';
import { registerSecurityHeaders } from './securityHeaders.js';
import { registerClientVersionCheck } from './clientVersion.js';
import { registerFlagRoutes } from './routes/flags.js';
import { registerGraphqlRoute } from './graphql/route.js';
import { registerPasswordResetRoutes } from './routes/passwordReset.js';
import type { EstimateService } from './services/estimate.js';
import type { JurisdictionsService } from './services/jurisdictions.js';
import type { PackUiService } from './services/packUi.js';
import type { ClientFlagService } from './services/flags.js';
import type { PortalService } from './services/portal.js';
import { tierOf } from './services/tierClaims.js';
import { acceptsBearer, bearerClients } from './bearerPolicy.js';
import type { DocumentClient, FilingClient, UpstreamResponse } from './upstream.js';
import { type ErrorReporter, NO_ERROR_REPORTER } from './services/errorReporting.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Present when the caller has a valid cookie session or bearer token. */
    auth?: {
      userId: string;
      roles: string[];
      via: 'cookie' | 'bearer';
      /** Access token to present to internal services. Never sent to the browser. */
      token: string;
      session?: Session;
      /** Set on case routes while an accountant acts for a client: `token` is then the exchanged one (PV10). */
      acting?: { grantId: string; clientUserId: string };
    };
  }
}

export interface Deps {
  config: Config;
  store: SessionStore;
  oidc: OidcClient;
  filing: FilingClient;
  documents: DocumentClient;
  /** Evaluates the client feature flags; when absent `/api/v1/flags` does not exist. */
  flags?: ClientFlagService;
  /** This BFF's own build for `GET /version`; defaults to the TAXFILLER_* environment variables. */
  buildInfo?: () => BuildInfo;
  /** The admin panel's sign-in and proxies; when absent `/api/admin` does not exist. */
  admin?: AdminDeps;
  /** Details, to finish, review, prepare and the prepared PDF; when absent those routes do not exist. */
  finish?: FinishDeps;
  /** Document requests of the accountant network (N12); when absent those routes do not exist. */
  documentRequests?: DocumentRequestService;
  /** History, compare and restore of a case (PV19); when absent those routes do not exist. */
  caseHistory?: CaseHistoryService;
  /** Corrective returns (PV20); when absent those routes do not exist. */
  corrections?: CorrectionService;
  /** The jurisdictions a person may start a return in (CY17); when absent `/api/v1/jurisdictions` does not exist. */
  jurisdictions?: JurisdictionsService;
  /** The country wording of a pack's screens (CY18); when absent `/api/v1/jurisdictions/:country/:year/ui` does not exist. */
  packUi?: PackUiService;
  /** The public legal texts (V08); when absent `/api/v1/legal` does not exist. */
  legal?: LegalService;
  /** Help articles and the person's own support requests (OP08); when absent those routes do not exist. */
  helpSupport?: HelpSupportService;
  /** The anonymous estimate (rate limited); when absent `/api/v1/estimate` does not exist. */
  estimate?: EstimateService;
  /** Sessions, "Download my data" and account deletion; when absent those routes do not exist. */
  account?: Omit<AccountDeps, 'endAllSessions' | 'endSessionsOf'>;
  /** The person's own accountant profile and its verification (N01); when absent those routes do not exist. */
  accountantProfile?: AccountantProfileService;
  /** Invitations, grants and "acting as" a client (PV10); when absent those routes do not exist. */
  delegation?: DelegationDeps;
  /** The person's own notification settings, push devices and in-app notices (O06); when absent those routes do not exist. */
  notifications?: RecordProxy;
  /** The firm workspace `/api/firm/v1` (AX13): screens, me, firm and records; when absent those routes do not exist. */
  firm?: FirmDeps;
  /** Joining a firm with an invitation code (AX04); when absent that route does not exist. */
  firmInvite?: FirmInviteDeps;
  portalInvite?: PortalInviteDeps;
  /** The workspace switcher (the person's firms and client portals, the active one); when absent those routes do not exist. */
  workspaces?: WorkspaceDeps;
  /** The accountant's workspaces (AC10): directory, slots, managed clients and the custodian switch. */
  accountantWorkspaces?: AccountantWorkspaceDeps;
  /** The desktop-to-phone document hand-off (flag `documents.qr_handoff`); when absent those routes do not exist. */
  handoff?: HandoffDeps;
  /** Client approval by one-time link (AC07, flag `accountant.client_approval_link`); when absent those routes do not exist. */
  approvalLinks?: ApprovalLinkDeps;
  /** The client portal `/api/portal/v1` (AX13 slice B); when absent those routes do not exist. */
  portal?: PortalService;
  /** AF15: the portal's live chat (chat state and, with NATS, the portal event stream). */
  portalLive?: PortalLiveDeps;
  /** Where the logger writes (tests capture it); standard output when absent. */
  logStream?: NodeJS.WritableStream;
  /** Keeps access tokens fresh; defaults to in-process single flight (production adds the Redis lock). */
  refresher?: SessionRefresher;
  now?: () => number;
  /** Limit for the filing-service lookup when listing documents (default 2000 ms). */
  proposalTimeoutMs?: number;
  /** OP01: reports the error handler's unexpected 500s to GlitchTip; the no-op reporter when absent. */
  errorReporter?: ErrorReporter;
}

const LOGIN_COOKIE = 'tf_login';
const LOGIN_TTL_SECONDS = 600;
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
]);

/** A case answer with the pack's languages in its jurisdiction (CY17); anything else, and any failure, as it was. */
async function withPackLanguages(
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

function problem(
  req: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  title: string,
) {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      type: `https://taxfiller.example/problems/${code}`,
      title,
      status,
      code,
      requestId: req.id,
    });
}

/**
 * OP01: hands an unexpected error to the reporter without waiting: the response never depends on it. Only the route
 * template, the method and the request id go with it (never the URL, headers, cookies, body or user).
 */
function reportUnexpected(reporter: ErrorReporter, err: unknown, req: FastifyRequest): void {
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

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const { config, store, oidc, filing, documents } = deps;
  const now = deps.now ?? Date.now;
  const proposalTimeoutMs = deps.proposalTimeoutMs ?? 2000;
  const cookieName = sessionCookieName(config);
  const idleSeconds = config.SESSION_IDLE_MINUTES * 60;
  const maxMs = config.SESSION_MAX_HOURS * 3600 * 1000;
  const errorReporter = deps.errorReporter ?? NO_ERROR_REPORTER;

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // never log credentials or cookies
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        remove: true,
      },
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(incoming)
        ? incoming
        : randomId(16);
    },
    bodyLimit: 1024 * 1024,
    // behind the gateway the caller's address is in X-Forwarded-For; the estimate limit uses it
    trustProxy: config.TRUST_PROXY,
  });

  await app.register(cookie);

  const cookieOptions = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax' as const,
    path: '/',
  };

  // every downstream call made while serving this request carries its trace headers and request id; with tracing on
  // (C20, src/telemetry.ts) the request's span is the parent of the calls' spans
  app.addHook('onRequest', (req, _reply, done) => {
    const trace = traceOf(req.headers, req.id);
    const traceparent = startRequestSpan(req, incomingTraceparent(req.headers));
    runWithTrace(traceparent ? { ...trace, traceparent } : trace, done);
  });
  app.addHook('onResponse', (req, reply, done) => {
    endRequestSpan(req, reply.statusCode);
    done();
  });
  registerMetricsRoute(app); // OP01: GET /metrics, not routed publicly

  // In development the web app is served from another port, so the browser needs explicit
  // permission to call this API with the cookie. Only the configured app origin is allowed;
  // behind the gateway both share one origin and this never triggers.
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
    reply.header('access-control-expose-headers', 'content-disposition,retry-after,etag,location');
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

  // a client older than the minimum gets 426 before sign-in and routing (PV16)
  if (deps.flags) registerClientVersionCheck(app, deps.flags);

  registerSecurityHeaders(app, { https: config.COOKIE_SECURE });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    // routes that opt into caching (page images) set their own value first
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });

  async function destroySession(reply: FastifyReply, id: string | undefined) {
    if (id) await store.delete(id);
    reply.clearCookie(cookieName, cookieOptions);
  }

  // one refresh per session at a time (here and across replicas), see sessionRefresh.ts
  const refresher = deps.refresher ?? new SingleFlightSessionRefresher(store, { idleSeconds, now });
  const renewTokens = oidcRenewer(oidc, now);
  const bearerAllowed = bearerClients(config.BEARER_CLIENT_IDS);

  // Authenticate: a bearer token (mobile app) or the session cookie (browser).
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
      await destroySession(reply, id);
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
    if (!SAFE_METHODS.has(req.method) && !ANONYMOUS_POSTS.has(path)) {
      const sent = req.headers['x-csrf-token'];
      if (typeof sent !== 'string' || !safeEqual(sent, session.csrfToken)) {
        return problem(req, reply, 403, 'csrf_token_invalid', 'Request could not be verified');
      }
    }
  });

  app.get('/api/v1/health', async () => ({ status: 'UP' }));
  registerVersionRoute(app, deps.buildInfo);
  // after the authentication hook: its own hook swaps in the acting token on case routes (finish and prepare too, so before them)
  if (deps.delegation) registerDelegationRoutes(app, deps.delegation);
  if (deps.firm) registerFirmRoutes(app, deps.firm);
  if (deps.firm) registerCalendarLinkRoute(app, deps.firm.records);
  if (deps.notifications) registerAccountNotificationRoutes(app, deps.notifications);
  const renewSession = sessionRenewer(refresher, store, renewTokens, idleSeconds);
  if (deps.firmInvite) registerFirmInviteRoutes(app, deps.firmInvite, renewSession);
  if (deps.portalInvite) registerPortalInviteRoutes(app, deps.portalInvite, renewSession);
  if (deps.workspaces) registerWorkspaceRoutes(app, deps.workspaces, renewSession);
  if (deps.accountantWorkspaces) registerAccountantWorkspaceRoutes(app, deps.accountantWorkspaces);
  if (deps.handoff) registerHandoffRoutes(app, deps.handoff);
  if (deps.approvalLinks) registerApprovalLinkRoutes(app, deps.approvalLinks);
  if (deps.portal) registerPortalRoutes(app, deps.portal, deps.portalLive);
  if (deps.portal) registerPublicBrandingRoute(app, deps.portal);
  if (deps.flags) registerFlagRoutes(app, deps.flags);
  if (deps.flags) registerGraphqlRoute(app, deps);
  if (deps.admin) await registerAdminRoutes(app, config, deps.admin);
  if (deps.finish) registerFinishRoutes(app, deps.finish);
  if (deps.documentRequests) registerDocumentRequestRoutes(app, deps.documentRequests);
  if (deps.caseHistory) registerCaseHistoryRoutes(app, deps.caseHistory);
  if (deps.corrections) registerCorrectionRoutes(app, deps.corrections);
  if (deps.jurisdictions) registerJurisdictionRoutes(app, deps.jurisdictions, deps.packUi);
  if (deps.estimate) registerEstimateRoutes(app, deps.estimate);
  if (deps.legal) registerLegalRoutes(app, deps.legal);
  if (deps.helpSupport) registerHelpSupportRoutes(app, deps.helpSupport);
  if (deps.accountantProfile) registerAccountantProfileRoutes(app, deps.accountantProfile);
  if (deps.account) {
    registerAccountRoutes(app, {
      ...deps.account,
      endAllSessions: async (req, reply) => {
        if (req.auth) await endSessionsOf(store, req.auth.userId);
        await destroySession(reply, req.auth?.session?.id);
      },
      endSessionsOf: async (userId, sid) => {
        await endSessionsOf(store, userId, sid);
      },
    });
  }
  registerPasswordResetRoutes(app, oidc);

  // ---- sign-in -----------------------------------------------------------------------------

  app.get('/api/v1/auth/login', async (_req, reply) => {
    const state = randomId(24);
    const { verifier, challenge } = newPkce();
    await store.putLogin(state, { verifier, createdAt: now() }, LOGIN_TTL_SECONDS);
    // binds the attempt to this browser, so a link prepared elsewhere cannot complete here
    reply.setCookie(LOGIN_COOKIE, state, {
      ...cookieOptions,
      path: '/api/v1/auth',
      maxAge: LOGIN_TTL_SECONDS,
    });
    return reply.redirect(oidc.authorizeUrl(state, challenge));
  });

  const CallbackQuery = z.object({ code: z.string().min(1).max(2048), state: z.string().min(1) });

  app.get('/api/v1/auth/callback', async (req, reply) => {
    const parsed = CallbackQuery.safeParse(req.query);
    const bound = req.cookies[LOGIN_COOKIE];
    reply.clearCookie(LOGIN_COOKIE, { ...cookieOptions, path: '/api/v1/auth' });
    if (!parsed.success || !bound || !safeEqual(bound, parsed.data.state)) {
      return problem(req, reply, 400, 'login_state_invalid', 'Sign-in could not be completed');
    }
    const attempt = await store.takeLogin(parsed.data.state);
    if (!attempt) {
      return problem(req, reply, 400, 'login_state_invalid', 'Sign-in could not be completed');
    }

    let session: Session;
    try {
      const tokens = await oidc.exchangeCode(parsed.data.code, attempt.verifier);
      const identity = await oidc.verifyAccessToken(tokens.accessToken);
      session = {
        id: randomId(), // always a new id at sign-in: an id planted beforehand is useless
        userId: identity.userId,
        roles: identity.roles,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessExpiresAt: now() + tokens.expiresInSeconds * 1000,
        csrfToken: randomId(24),
        createdAt: now(),
        lastSeenAt: now(),
        ...(identity.sid ? { sid: identity.sid } : {}),
      };
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, 'code exchange failed');
      return problem(req, reply, 400, 'login_failed', 'Sign-in could not be completed');
    }

    const previous = req.cookies[cookieName];
    if (previous) await store.delete(previous);
    await store.set(session, idleSeconds);
    reply.setCookie(cookieName, session.id, cookieOptions);
    return reply.redirect(config.APP_URL);
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    if (req.auth?.via !== 'cookie') return reply.code(204).send();
    const { session, token } = req.auth;
    // identity's side of this sign-in ends too: its refresh token, its entry under "Your devices" and identity's browser
    // session of it (single sign-on; identity refuses that browser session from then on). Tried twice; the BFF session
    // goes either way, and with it the only copy of the refresh token
    if (session?.sid && deps.account) {
      const ended = await deps.account.account.endSignIn(token, session.sid).catch(() => undefined);
      if (!ended?.ok)
        req.log.warn({ userId: req.auth.userId }, 'identity session not ended at sign-out');
    }
    await destroySession(reply, session?.id);
    return reply.code(204).send();
  });

  // ---- account ------------------------------------------------------------------------------

  const Register = z.object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(128),
    acceptTerms: z.boolean().optional(),
  });

  app.post('/api/v1/auth/register', async (req, reply) => {
    const parsed = Register.safeParse(req.body);
    if (!parsed.success) {
      return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
    }
    const { email, password, acceptTerms } = parsed.data;
    const channel = consentChannel(req.headers['x-client-platform']);
    const res = await oidc.register(
      email,
      password,
      acceptTerms === undefined ? undefined : { acceptTerms, channel },
    );
    if (res.status === 202) return reply.code(202).send({ status: 'verification_sent' });
    const code = (res.body as { code?: string } | undefined)?.code;
    if (res.status === 400 && code === 'weak_password') {
      return problem(req, reply, 400, 'weak_password', 'Choose a longer or less common password');
    }
    if (res.status === 400 && code === 'terms_not_accepted') {
      return problem(
        req,
        reply,
        400,
        'terms_not_accepted',
        'Accept the terms to create an account',
      );
    }
    if (res.status === 400) {
      return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
    }
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  });

  const VerifyEmail = z.object({ token: z.string().min(1).max(200) });

  app.post('/api/v1/auth/verify-email', async (req, reply) => {
    const parsed = VerifyEmail.safeParse(req.body);
    if (!parsed.success) {
      return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
    }
    const res = await oidc.verifyEmail(parsed.data.token);
    if (res.status === 204) return reply.code(204).send();
    if (res.status === 400) {
      return problem(req, reply, 400, 'invalid_or_expired_link', 'This link is not valid any more');
    }
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  });

  app.get('/api/v1/me', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const { userId, roles, via, session, token } = req.auth;
    return {
      id: userId,
      roles,
      // the account tier from the token (AC02); GET /api/v1/me/tier reads it fresh from identity
      tier: tierOf(token),
      via,
      // the browser sends this back in the x-csrf-token header on changing requests
      csrfToken: session?.csrfToken,
      sessionExpiresAt: session ? new Date(session.createdAt + maxMs).toISOString() : undefined,
      // the client an accountant currently acts for, if any (no token)
      acting:
        session && deps.delegation
          ? ((await deps.delegation.acting.current(session.id)) ?? null)
          : null,
    };
  });

  // ---- tax cases and the questionnaire -------------------------------------------------------

  /**
   * Passes an internal service's answer on. Client errors keep their status and stable code;
   * anything else becomes a generic upstream error, so internals never reach the browser.
   */
  function relay(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
    if (res.status >= 200 && res.status < 300) return reply.code(res.status).send(res.body);
    if (res.status >= 400 && res.status < 500) {
      const code = (res.body as { code?: string } | undefined)?.code ?? 'request_failed';
      const status = res.status === 401 ? 502 : res.status;
      return problem(
        req,
        reply,
        status,
        status === 502 ? 'upstream_error' : code,
        'Request failed',
      );
    }
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  }

  /**
   * Both optional (CY17): a missing country or year is the pack registry's default, which filing-service
   * decides. A lower-case country is accepted and sent in capitals.
   */
  const CaseBody = z.object({
    taxYear: z.number().int().min(2020).max(2100).optional(),
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .transform((c) => c.toUpperCase())
      .optional(),
  });
  const CaseParams = z.object({ id: z.string().uuid() });
  const AnswerParams = z.object({
    id: z.string().uuid(),
    key: z.string().regex(/^[A-Za-z0-9_]{1,40}$/),
  });
  const AtQuery = z.object({ at: z.string().regex(/^[A-Za-z0-9_]{1,40}$/) });
  // `view=block` asks for the desktop block page; any other value is dropped, not an error
  const ViewQuery = z.object({ view: z.literal('block') });
  const AnswerBody = z.object({ value: z.unknown() });

  app.post('/api/v1/cases', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = CaseBody.safeParse(req.body ?? {});
    if (!body.success)
      return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
    const res = await filing.createCase(req.auth.token, {
      ...(body.data.country ? { country: body.data.country } : {}),
      ...(body.data.taxYear ? { taxYear: body.data.taxYear } : {}),
    });
    // the registry could not be read: the screen offers "try again" instead of a generic upstream error
    const code = (res.body as { code?: string } | undefined)?.code;
    if (res.status === 503 && code === 'engine_unavailable')
      return problem(req, reply, 503, code, 'Please try again');
    return relay(req, reply, await withPackLanguages(deps.jurisdictions, req, res));
  });

  app.get('/api/v1/cases', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return relay(
      req,
      reply,
      await withPackLanguages(deps.jurisdictions, req, await filing.listCases(req.auth.token)),
    );
  });

  app.get('/api/v1/cases/:id/interview', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    // an `at` that is not a plausible question key is dropped, not an error
    const at = AtQuery.safeParse(req.query);
    return relay(
      req,
      reply,
      await filing.interview(
        req.auth.token,
        params.data.id,
        at.success ? at.data.at : undefined,
        ViewQuery.safeParse(req.query).success ? 'block' : undefined,
      ),
    );
  });

  app.put('/api/v1/cases/:id/answers/:key', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = AnswerParams.safeParse(req.params);
    const body = AnswerBody.safeParse(req.body);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    if (!body.success)
      return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
    const ifMatch =
      typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;
    return relay(
      req,
      reply,
      await filing.answer(
        req.auth.token,
        params.data.id,
        params.data.key,
        body.data.value,
        ViewQuery.safeParse(req.query).success ? { ifMatch, view: 'block' } : { ifMatch },
      ),
    );
  });

  // ---- documents -----------------------------------------------------------------------------

  const DocParams = z.object({ id: z.string().uuid(), documentId: z.string().uuid() });
  const DocType = z.string().regex(/^[a-z0-9_]{1,40}$/);
  const FieldMap = z.record(z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/), z.unknown());
  const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // document-service's limit (P08: 413 here, before any call)
  const CreateDoc = z.object({
    docTypeHint: DocType.optional(),
    contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
    size: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
    filename: z.string().min(1).max(255),
  });
  const ConfirmBody = z.object({ fields: FieldMap });
  const ManualBody = z.object({ docType: DocType, fields: FieldMap });
  const PageFile = z.string().regex(/^\d{1,3}\.png$/);

  /** An unreachable service is the same as a 502 answer, so callers deal with one shape. */
  async function up(call: Promise<UpstreamResponse>): Promise<UpstreamResponse> {
    try {
      return await call;
    } catch {
      return { status: 502, body: undefined };
    }
  }
  const isOk = (r: UpstreamResponse) => r.status >= 200 && r.status < 300;
  const ifMatchOf = (req: FastifyRequest) =>
    typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;
  const invalid = (req: FastifyRequest, reply: FastifyReply) =>
    problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');

  app.get('/api/v1/cases/:id', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const found = await up(filing.getCase(req.auth.token, params.data.id));
    return relay(req, reply, await withPackLanguages(deps.jurisdictions, req, found));
  });

  interface CaseDocEntry {
    documentId: string;
    docType?: string | null;
    source: string;
    status: string;
    warnings?: unknown[];
    at?: string;
    /** Short name from the type's labelField (an employer or recipient name), when filled in (J08). */
    label?: string | null;
  }

  /** One call to filing-service, with a limit; any problem returns nothing (the user sees no error). */
  async function caseDocuments(token: string, caseId: string): Promise<CaseDocEntry[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<UpstreamResponse>((resolve) => {
      timer = setTimeout(() => resolve({ status: 504, body: undefined }), proposalTimeoutMs);
    });
    const r = await Promise.race([up(filing.caseDocuments(token, caseId)), limit]);
    clearTimeout(timer);
    const list = (r.body as { documents?: unknown } | undefined)?.documents;
    if (!isOk(r) || !Array.isArray(list)) return [];
    return list.filter(
      (e): e is CaseDocEntry =>
        typeof (e as CaseDocEntry)?.documentId === 'string' &&
        typeof (e as CaseDocEntry).source === 'string' &&
        typeof (e as CaseDocEntry).status === 'string',
    );
  }

  /**
   * Adds what filing-service knows to the documents from document-service, from one call: scanned
   * documents get their proposal status (`confirmed: true` once the user confirmed), typed-by-hand
   * ones get `typed: true`. A typed document that document-service never saw (the user typed it
   * without uploading) is added as its own entry. If filing-service does not answer, the list is
   * left as document-service reported it.
   */
  function withFilingState(stored: unknown[], entries: CaseDocEntry[]): unknown[] {
    if (entries.length === 0) return stored;
    const byId = new Map(entries.map((e) => [e.documentId, e]));
    const seen = new Set<string>();
    const merged = stored.map((d) => {
      const id = (d as { documentId?: unknown })?.documentId;
      const e = typeof id === 'string' ? byId.get(id) : undefined;
      if (!e) return d;
      seen.add(e.documentId);
      return {
        ...(d as object),
        source: e.source,
        proposalStatus: e.status,
        ...(e.source === 'TYPED' ? { typed: true } : {}),
        ...(e.source === 'SCANNED' && e.status === 'confirmed' ? { confirmed: true } : {}),
        ...(e.warnings && e.warnings.length > 0 ? { warnings: e.warnings } : {}),
        ...(e.label ? { label: e.label } : {}),
      };
    });
    const typedOnly = entries
      .filter((e) => e.source === 'TYPED' && !seen.has(e.documentId))
      .map((e) => ({
        documentId: e.documentId,
        status: 'done',
        docType: e.docType ?? null,
        source: 'TYPED',
        typed: true,
        ...(e.label ? { label: e.label } : {}),
        ...(e.at ? { createdAt: e.at, updatedAt: e.at } : {}),
      }));
    return [...merged, ...typedOnly];
  }

  app.get('/api/v1/cases/:id/documents', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const { token } = req.auth;
    const [needed, stored, entries] = await Promise.all([
      up(filing.requiredDocuments(token, params.data.id)),
      up(documents.list(token, params.data.id)),
      caseDocuments(token, params.data.id),
    ]);
    // access problems are never softened: a stranger must not see an empty-but-fine page
    for (const r of [needed, stored]) {
      if (r.status === 403 || r.status === 404) return relay(req, reply, r);
    }
    if (!isOk(needed) && !isOk(stored)) return relay(req, reply, needed);
    const listOf = (r: UpstreamResponse): unknown[] => {
      const v = (r.body as { documents?: unknown } | undefined)?.documents;
      return isOk(r) && Array.isArray(v) ? v : [];
    };
    const result: Record<string, unknown> = {
      required: listOf(needed),
      documents: withFilingState(listOf(stored), entries),
    };
    // either half may be missing while the other service is down: show what we have
    if (!isOk(needed) || !isOk(stored)) result.partial = true;
    return reply.send(result);
  });

  app.get('/api/v1/cases/:id/documents/required', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    return relay(req, reply, await up(filing.requiredDocuments(req.auth.token, params.data.id)));
  });

  app.get('/api/v1/cases/:id/documents/fields/:docType', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = z.object({ id: z.string().uuid(), docType: DocType }).safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_type_unknown', 'Not found');
    return relay(
      req,
      reply,
      await up(filing.documentFields(req.auth.token, params.data.id, params.data.docType)),
    );
  });

  app.get('/api/v1/cases/:id/documents/:documentId/values', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    reply.header('cache-control', 'no-store');
    return relay(
      req,
      reply,
      await up(filing.documentValues(req.auth.token, params.data.id, params.data.documentId)),
    );
  });

  app.post('/api/v1/cases/:id/documents', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const declared = (req.body as { size?: unknown } | undefined)?.size;
    if (typeof declared === 'number' && declared > MAX_UPLOAD_BYTES) {
      return problem(req, reply, 413, 'file_too_large', 'The file is larger than 20 MB');
    }
    const body = CreateDoc.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const found = await up(filing.getCase(req.auth.token, params.data.id));
    if (!isOk(found)) return relay(req, reply, found);
    const taxYear = (found.body as { taxYear?: unknown } | undefined)?.taxYear;
    if (typeof taxYear !== 'number') {
      return problem(req, reply, 502, 'upstream_error', 'Please try again');
    }
    const { docTypeHint, ...rest } = body.data;
    return relay(
      req,
      reply,
      await up(
        documents.create(req.auth.token, {
          caseId: params.data.id,
          taxYear,
          ...(docTypeHint ? { typeHint: docTypeHint } : {}),
          ...rest,
        }),
      ),
    );
  });

  app.post('/api/v1/cases/:id/documents/:documentId/complete', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    return relay(req, reply, await up(documents.complete(req.auth.token, params.data.documentId)));
  });

  app.get('/api/v1/cases/:id/documents/:documentId', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    return relay(req, reply, await up(documents.get(req.auth.token, params.data.documentId)));
  });

  app.delete('/api/v1/cases/:id/documents/:documentId', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    // What the user confirmed or typed lives in filing-service: remove it first (it moves the case
    // version). A document it does not know (a scan nobody confirmed) is only in document-service.
    const stored = await up(
      filing.removeDocument(req.auth.token, params.data.id, params.data.documentId, ifMatchOf(req)),
    );
    if (!isOk(stored) && stored.status !== 404) return relay(req, reply, stored);
    const file = await up(documents.remove(req.auth.token, params.data.documentId));
    // a typed document never reached document-service: its "not found" is fine when filing removed it
    if (isOk(stored) && (isOk(file) || file.status === 404))
      return reply.code(200).send(stored.body);
    return relay(req, reply, file);
  });

  app.get('/api/v1/cases/:id/documents/:documentId/pages/:file', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.extend({ file: PageFile }).safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'page_not_found', 'Not found');
    const page = Number.parseInt(params.data.file, 10);
    let res;
    try {
      res = await documents.pageImage(req.auth.token, params.data.documentId, page);
    } catch (e) {
      return upstreamFailure(req, reply, e, 'upstream_error');
    }
    if (res.status !== 200 || !Buffer.isBuffer(res.body)) return relay(req, reply, res);
    // the page holds personal data: cache only in this browser, and only briefly
    return reply
      .code(200)
      .header('cache-control', 'private, max-age=300')
      .type('image/png')
      .send(res.body);
  });

  app.get('/api/v1/cases/:id/proposals/:documentId', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    return relay(
      req,
      reply,
      await up(filing.proposal(req.auth.token, params.data.id, params.data.documentId)),
    );
  });

  app.post('/api/v1/cases/:id/proposals/:documentId/confirm', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    const body = ConfirmBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return relay(
      req,
      reply,
      await up(
        filing.confirm(
          req.auth.token,
          params.data.id,
          params.data.documentId,
          body.data.fields,
          ifMatchOf(req),
        ),
      ),
    );
  });

  app.post('/api/v1/cases/:id/documents/:documentId/manual', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = DocParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
    const body = ManualBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return relay(
      req,
      reply,
      await up(filing.manual(req.auth.token, params.data.id, params.data.documentId, body.data)),
    );
  });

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
    if (status && status >= 400 && status < 500) {
      return problem(req, reply, status, 'malformed_request', 'The request could not be read');
    }
    req.log.error({ err: (err as Error).message }, 'unexpected error');
    reportUnexpected(errorReporter, err, req);
    return problem(req, reply, 500, 'internal_error', 'Something went wrong');
  });

  return app;
}
