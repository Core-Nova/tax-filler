import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import {
  CaseParams,
  InlineQuery,
  PreparationParams,
  PrepareBody,
  PutDetailsBody,
  RevealQuery,
} from '../schemas/finish.js';
import type { ApprovalService } from '../services/approval.js';
import type { FinishService } from '../services/finish.js';
import type { HomeService } from '../services/home.js';
import type { PrepareService } from '../services/prepare.js';
import { registerApprovalRoutes } from './approval.js';
import { registerHomeRoute } from './home.js';
import { invalid, problem, problemWith } from './problem.js';

export interface FinishDeps {
  finish: FinishService;
  prepare: PrepareService;
  /** `GET /api/v1/home`; absent in older wiring, then the route does not exist. */
  home?: HomeService;
  /** Send to the client, approve, send back (PV11); absent in older wiring, then those routes do not exist. */
  approval?: ApprovalService;
}

const ifMatchOf = (req: FastifyRequest) =>
  typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;

/** Sends a service outcome: the value as JSON, or the failure as a problem. Nothing is logged. */
function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).send(outcome.value);
}

/** The signed-in caller and the case id, or the reply that refuses the request. */
function caller(req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) {
    void problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return null;
  }
  const params = CaseParams.safeParse(req.params);
  if (!params.success) {
    void problem(req, reply, 404, 'case_not_found', 'Not found');
    return null;
  }
  return { token: req.auth.token, caseId: params.data.id };
}

function registerDetailsRoutes(app: FastifyInstance, { finish }: FinishDeps): void {
  app.get('/api/v1/cases/:id/details', async (req, reply) => {
    const who = caller(req, reply);
    if (!who) return reply;
    const reveal = RevealQuery.safeParse(req.query).success;
    reply.header('cache-control', 'no-store');
    return send(req, reply, await finish.details(who, who.caseId, reveal));
  });

  app.put('/api/v1/cases/:id/details', async (req, reply) => {
    const who = caller(req, reply);
    if (!who) return reply;
    const body = PutDetailsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    reply.header('cache-control', 'no-store');
    return send(req, reply, await finish.putDetails(who, who.caseId, body.data, ifMatchOf(req)));
  });
}

function registerReviewRoutes(app: FastifyInstance, { finish }: FinishDeps): void {
  app.get('/api/v1/cases/:id/missing', async (req, reply) => {
    const who = caller(req, reply);
    if (!who) return reply;
    return send(req, reply, await finish.missing(who, who.caseId));
  });

  app.get('/api/v1/cases/:id/review', async (req, reply) => {
    const who = caller(req, reply);
    if (!who) return reply;
    return send(req, reply, await finish.review(who, who.caseId));
  });
}

function registerPrepareRoutes(app: FastifyInstance, { finish, prepare }: FinishDeps): void {
  app.post('/api/v1/cases/:id/prepare', async (req, reply) => {
    const who = caller(req, reply);
    if (!who) return reply;
    const body = PrepareBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(
      req,
      reply,
      await prepare.prepare(who, who.caseId, ifMatchOf(req), body.data.acknowledged),
    );
  });

  app.get('/api/v1/cases/:id/preparations/:preparationId/form.pdf', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PreparationParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'preparation_not_found', 'Not found');
    const outcome = await finish.pdf(req.auth, params.data.id, params.data.preparationId);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    const inline = InlineQuery.safeParse(req.query).success;
    // the form holds personal data: never cached, streamed straight through, never logged
    return reply
      .code(200)
      .header('cache-control', 'private, no-store')
      .header(
        'content-disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${outcome.value.filename}"`,
      )
      .type('application/pdf')
      .send(outcome.value.stream);
  });
}

/** The `finish` routes: details, to finish, review, prepare, the prepared PDF and client approval. */
export function registerFinishRoutes(app: FastifyInstance, deps: FinishDeps): void {
  registerDetailsRoutes(app, deps);
  registerReviewRoutes(app, deps);
  registerPrepareRoutes(app, deps);
  if (deps.home) registerHomeRoute(app, deps.home);
  if (deps.approval) registerApprovalRoutes(app, deps.approval);
}
