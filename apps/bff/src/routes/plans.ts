import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import type { PlanCaller } from '../models/plans.js';
import {
  IdempotencyKeyHeader,
  PlanLanguageQuery,
  PlanParams,
  PlanPurchaseBody,
  PlanTermsParams,
  PlanWithdrawalBody,
  purchaseInputOf,
  withdrawalInputOf,
} from '../schemas/plans.js';
import type { PlansService } from '../services/plans.js';
import { invalid, problem, problemWith } from './problem.js';

const callerOf = (req: FastifyRequest): PlanCaller | undefined =>
  req.auth
    ? {
        userId: req.auth.userId,
        roles: req.auth.roles,
        token: req.auth.token,
        acting: req.auth.acting !== undefined,
      }
    : undefined;

function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).send(outcome.value);
}

/** V42: the plan's terms, the stored confirmation, ending the contract and the check before a deletion. */
function registerContractRoutes(app: FastifyInstance, plans: PlansService): void {
  app.get('/api/v1/plans/:key/terms/:version', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PlanTermsParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const query = PlanLanguageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { key, version } = params.data;
    return send(req, reply, await plans.terms(who, key, version, query.data.language ?? 'bg'));
  });

  app.get('/api/v1/plan-purchases/closing-check', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await plans.closingCheck(who));
  });

  app.get('/api/v1/plan-purchases/:id/confirmation', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PlanParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const query = PlanLanguageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const language = query.data.language ?? 'bg';
    return send(req, reply, await plans.confirmation(who, params.data.id, language));
  });

  app.post('/api/v1/plan-purchases/:id/termination', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PlanParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return send(req, reply, await plans.end(who, params.data.id));
  });
}

/**
 * `/api/v1/plans` (V31) and `/api/v1/plan-purchases*` (V14), flag `billing.withdrawal`: the plans on offer, the person's paid plans, paying for one on the provider's page (V31) and the online withdrawal
 * statement (ЗЗП чл. 52а [verify]), passed on to billing-service with the caller's own token. For a cookie session or
 * the phone app's bearer; in person only (403 `owner_in_person_required` while acting for a client).
 */
export function registerPlanRoutes(app: FastifyInstance, plans: PlansService): void {
  registerContractRoutes(app, plans);

  app.get('/api/v1/plans', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await plans.offers(who));
  });

  app.get('/api/v1/plan-purchases', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await plans.list(who));
  });

  app.post('/api/v1/plan-purchases', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = PlanPurchaseBody.safeParse(req.body);
    const key = req.headers['idempotency-key'];
    const keyOk = key === undefined || IdempotencyKeyHeader.safeParse(key).success;
    if (!body.success || !keyOk) return invalid(req, reply);
    return send(
      req,
      reply,
      await plans.purchase(who, purchaseInputOf(body.data), key as string | undefined),
    );
  });

  app.post('/api/v1/plan-purchases/:id/checkout', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PlanParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return send(req, reply, await plans.checkout(who, params.data.id));
  });

  app.post('/api/v1/plan-purchases/:id/withdrawal', async (req, reply) => {
    const who = callerOf(req);
    if (!who) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = PlanParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = PlanWithdrawalBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(
      req,
      reply,
      await plans.withdraw(who, params.data.id, withdrawalInputOf(body.data)),
    );
  });
}
