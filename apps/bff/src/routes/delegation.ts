import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { OWNER_IN_PERSON, ownerInPersonOnly, usesActingToken } from '../models/delegation.js';
import { AcceptBody, GrantParams, IdParams, InvitationBody } from '../schemas/delegation.js';
import type { ActingService, DelegationService } from '../services/delegation.js';
import { invalid, problem, problemWith } from './problem.js';

export interface DelegationDeps {
  delegations: DelegationService;
  acting: ActingService;
}

/** Sends a service outcome: the value as JSON, or the failure as a problem. */
function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return problemWith(req, reply, outcome);
  if (outcome.status === 204) return reply.code(204).send();
  return reply.code(outcome.status).send(outcome.value);
}

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

/** The client side: invite, cancel an invitation, list and end grants. Identity decides who may. */
function registerGrantRoutes(app: FastifyInstance, { delegations }: DelegationDeps): void {
  app.get('/api/v1/delegations', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    return send(req, reply, await delegations.list(req.auth.token));
  });

  app.post('/api/v1/delegations/invitations', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const body = InvitationBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await delegations.invite(req.auth.token, body.data));
  });

  app.delete('/api/v1/delegations/invitations/:id', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'invitation_not_found', 'Not found');
    return send(req, reply, await delegations.cancelInvitation(req.auth.token, params.data.id));
  });

  app.delete('/api/v1/delegations/:id', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'grant_not_found', 'Not found');
    return send(req, reply, await delegations.revoke(req.auth.token, params.data.id));
  });
}

/** The accountant side: accept an invitation, list clients, open a client and switch back. */
function registerAccountantRoutes(
  app: FastifyInstance,
  { delegations, acting }: DelegationDeps,
): void {
  app.post('/api/v1/delegations/invitations/accept', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const body = AcceptBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await delegations.accept(req.auth.token, body.data.code));
  });

  app.get('/api/v1/clients', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    return send(req, reply, await delegations.clients(req.auth.token));
  });

  app.post('/api/v1/clients/:grantId/session', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = GrantParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'grant_not_found', 'Not found');
    const session = req.auth.session;
    if (!session)
      return problem(req, reply, 409, 'session_required', 'A browser session is needed');
    const outcome = await acting.open(session, params.data.grantId);
    if (outcome.ok)
      req.log.info(
        { userId: req.auth.userId, grantId: params.data.grantId },
        'acting for a client',
      );
    return send(req, reply, outcome);
  });

  app.delete('/api/v1/clients/:grantId/session', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = GrantParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'grant_not_found', 'Not found');
    if (req.auth.session) await acting.close(req.auth.session.id, params.data.grantId);
    return reply.code(204).send();
  });
}

/**
 * Case routes run with the acting token while the accountant acts for a client. Added after the authentication hook,
 * so it sees `req.auth`; a refused renewal (grant revoked or ended) ends acting and answers the refusal. Owner-in-person
 * routes (consents, paid plans) are refused while acting, before any service is called: they carry the accountant's
 * own token, so the service could not tell that it is asked on a client's behalf.
 */
function registerActingHook(app: FastifyInstance, { acting }: DelegationDeps): void {
  app.addHook('preHandler', async (req, reply) => {
    const session = req.auth?.session;
    const path = req.url.split('?')[0] ?? '';
    if (!req.auth || !session) return;
    if (ownerInPersonOnly(path, req.method)) {
      if (!(await acting.current(session.id))) return;
      reply.header('cache-control', 'no-store');
      return problemWith(req, reply, OWNER_IN_PERSON);
    }
    if (!usesActingToken(path)) return;
    const current = await acting.tokenFor(session);
    if (!current) return;
    if (!current.ok) return problemWith(req, reply, current);
    req.auth.token = current.token;
    req.auth.acting = {
      grantId: current.acting.grantId,
      clientUserId: current.acting.clientUserId,
    };
  });
}

/** Delegation routes (PV10): invitations, grants and "acting as" a client. */
export function registerDelegationRoutes(app: FastifyInstance, deps: DelegationDeps): void {
  registerGrantRoutes(app, deps);
  registerAccountantRoutes(app, deps);
  registerActingHook(app, deps);
}
