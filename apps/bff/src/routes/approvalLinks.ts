import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import type { RateLimiter } from '../rateLimit.js';
import { CaseParams } from '../schemas/finish.js';
import {
  LinkDecisionBody,
  LinkTokenBody,
  LinkVerifyBody,
  SendLinkBody,
} from '../schemas/approvalLinks.js';
import type { ApprovalLinkService, StepFailure } from '../services/approvalLinks.js';
import { invalid, problem, problemWith } from './problem.js';

export interface ApprovalLinkDeps {
  links: ApprovalLinkService;
  limiter: RateLimiter;
  /** Calls per caller address and window on the public link routes. */
  limit: number;
  windowSeconds: number;
  cookieSecure: boolean;
}

/** The approval token's cookie: HttpOnly, only for the link routes, strict same-site, gone after the decision. */
export const APPROVAL_COOKIE = 'tf_apl';
const COOKIE_PATH = '/api/v1/approval-links';

const cookieOptions = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: 'strict' as const,
  path: COOKIE_PATH,
});

/** A problem with the numbers a link step may carry; `retry-after` on 429. */
function sendStepFailure(req: FastifyRequest, reply: FastifyReply, failure: StepFailure) {
  if (failure.retryAfterSeconds !== undefined)
    reply.header('retry-after', String(failure.retryAfterSeconds));
  return reply
    .code(failure.status)
    .type('application/problem+json')
    .send({
      type: `https://taxfiller.example/problems/${failure.code}`,
      title: 'The request could not be completed',
      status: failure.status,
      code: failure.code,
      requestId: req.id,
      ...(failure.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: failure.retryAfterSeconds }
        : {}),
      ...(failure.attemptsLeft !== undefined ? { attemptsLeft: failure.attemptsLeft } : {}),
    });
}

function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return sendStepFailure(req, reply, outcome);
  return reply.code(outcome.status).send(outcome.value);
}

/** Too many calls from this address: 429 `rate_limited` with `retry-after`, nothing is called. */
async function limited(deps: ApprovalLinkDeps, req: FastifyRequest, reply: FastifyReply) {
  const verdict = await deps.limiter.hit('approval-link', req.ip, deps.limit, deps.windowSeconds);
  if (verdict.allowed) return false;
  await sendStepFailure(req, reply, {
    ok: false,
    status: 429,
    code: 'rate_limited',
    retryAfterSeconds: verdict.retryAfterSeconds,
  });
  return true;
}

/** The accountant's side, under `/api/v1/cases/` so the acting (custodian) token is the case token. */
function registerSenderRoutes(app: FastifyInstance, { links }: ApprovalLinkDeps) {
  app.post('/api/v1/cases/:id/approval-link', async (req, reply) => {
    const session = req.auth?.session;
    if (!req.auth || !session)
      return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    if (!SendLinkBody.safeParse(req.body ?? {}).success) return invalid(req, reply);
    const sender = {
      userId: req.auth.userId,
      roles: req.auth.roles,
      ownToken: session.accessToken,
      actingToken: req.auth.token,
      sessionId: session.id,
    };
    const outcome = await links.send(sender, params.data.id);
    if (outcome.ok) req.log.info({ userId: req.auth.userId }, 'approval link requested');
    reply.header('cache-control', 'no-store');
    return outcome.ok
      ? reply.code(outcome.status).send(outcome.value)
      : problemWith(req, reply, outcome);
  });

  app.get('/api/v1/cases/:id/approval-links', async (req, reply) => {
    const session = req.auth?.session;
    if (!req.auth || !session)
      return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const sender = {
      userId: req.auth.userId,
      roles: req.auth.roles,
      ownToken: session.accessToken,
      actingToken: req.auth.token,
      sessionId: session.id,
    };
    reply.header('cache-control', 'no-store');
    const outcome = await links.list(sender, params.data.id);
    return outcome.ok ? reply.code(200).send(outcome.value) : problemWith(req, reply, outcome);
  });
}

/** The client's page: no session; the link token travels in the body, never in a URL the BFF logs. */
function registerPageRoutes(app: FastifyInstance, deps: ApprovalLinkDeps) {
  const { links } = deps;
  app.post('/api/v1/approval-links/open', async (req, reply) => {
    const body = LinkTokenBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await limited(deps, req, reply)) return reply;
    return send(req, reply, await links.open(body.data.token));
  });

  app.post('/api/v1/approval-links/code', async (req, reply) => {
    const body = LinkTokenBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await limited(deps, req, reply)) return reply;
    return send(req, reply, await links.sendCode(body.data.token));
  });

  app.post('/api/v1/approval-links/verify', async (req, reply) => {
    const body = LinkVerifyBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await limited(deps, req, reply)) return reply;
    const outcome = await links.verify(body.data.token, body.data.code);
    if (!outcome.ok) return send(req, reply, outcome);
    const seconds = Math.floor((Date.parse(outcome.value.expiresAt) - Date.now()) / 1000);
    reply.setCookie(APPROVAL_COOKIE, outcome.value.approvalToken, {
      ...cookieOptions(deps.cookieSecure),
      maxAge: Math.max(1, seconds),
    });
    return send(req, reply, {
      ok: true,
      status: 200,
      value: { expiresAt: outcome.value.expiresAt },
    });
  });
}

const tokenOf = (req: FastifyRequest) => req.cookies[APPROVAL_COOKIE];

const codeFirst = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'approval_code_required', 'Enter the code from the e-mail first');

/** After the code: the bound return and the decision, with the approval token from the cookie only. */
function registerDecisionRoutes(app: FastifyInstance, deps: ApprovalLinkDeps) {
  const { links } = deps;
  app.get('/api/v1/approval-links/case', async (req, reply) => {
    const token = tokenOf(req);
    if (!token) return codeFirst(req, reply);
    return send(req, reply, await links.linkedCase(token));
  });

  app.post('/api/v1/approval-links/decision', async (req, reply) => {
    const token = tokenOf(req);
    if (!token) return codeFirst(req, reply);
    const body = LinkDecisionBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await links.decide(token, body.data);
    // the link decides once: after a decision (or when it is gone) the cookie has nothing left to do
    if (outcome.ok || outcome.status === 410)
      reply.clearCookie(APPROVAL_COOKIE, cookieOptions(deps.cookieSecure));
    return send(req, reply, outcome);
  });
}

/**
 * Client approval by one-time link (AC07, flag `accountant.client_approval_link`): the accountant's "send the link" and
 * its state under the case routes, and the client's page routes under `/api/v1/approval-links` (no session, no CSRF
 * token: the link token, the mailed code and then the strict same-site approval cookie are the proof). Rate limited per
 * address. No token, code, reason or address is logged.
 */
export function registerApprovalLinkRoutes(app: FastifyInstance, deps: ApprovalLinkDeps): void {
  registerSenderRoutes(app, deps);
  registerPageRoutes(app, deps);
  registerDecisionRoutes(app, deps);
}
