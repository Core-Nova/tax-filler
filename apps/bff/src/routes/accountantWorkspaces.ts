import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { consentChannel } from '../models/account.js';
import {
  ClientClaimBody,
  ClientParams,
  CreateClientBody,
  EmptyBody,
  InviteClientBody,
  SlotsQuery,
  WorkspaceParams,
} from '../schemas/accountantWorkspaces.js';
import type {
  AccountantWorkspaceService,
  Caller,
  ClientClaimService,
} from '../services/accountantWorkspaces.js';
import { invalid, problem, problemWith } from './problem.js';

export interface AccountantWorkspaceDeps {
  workspaces: AccountantWorkspaceService;
  /** The public claim of a managed client (AC06); absent, `/api/v1/auth/client-claims/accept` does not exist. */
  claims?: ClientClaimService;
}

function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return problemWith(req, reply, outcome);
  if (outcome.status === 204) return reply.code(204).send();
  return reply.code(outcome.status).send(outcome.value);
}

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

const workspaceNotFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'workspace_not_found', 'Not found');

const clientNotFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'client_not_found', 'Not found');

const callerOf = (req: FastifyRequest): Caller | undefined =>
  req.auth ? { userId: req.auth.userId, roles: req.auth.roles, token: req.auth.token } : undefined;

/** The directory and the slots: identity and billing with the caller's own token. */
function registerDirectoryRoutes(app: FastifyInstance, { workspaces }: AccountantWorkspaceDeps) {
  app.get('/api/v1/workspaces', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    return send(req, reply, await workspaces.list(req.auth.token));
  });

  app.get('/api/v1/workspaces/:id', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = WorkspaceParams.safeParse(req.params);
    if (!params.success) return workspaceNotFound(req, reply);
    return send(req, reply, await workspaces.get(req.auth.token, params.data.id));
  });

  app.get('/api/v1/workspaces/:id/slots', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = WorkspaceParams.safeParse(req.params);
    if (!params.success) return workspaceNotFound(req, reply);
    const query = SlotsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, await workspaces.slots(req.auth.token, params.data.id, query.data));
  });
}

const validationFailed: Outcome<unknown> = { ok: false, status: 400, code: 'validation_failed' };
const sessionRequired: Outcome<unknown> = { ok: false, status: 409, code: 'session_required' };

/** The managed clients (AC06): flag `accountant.workspace_clients` off is 404; identity decides the rest. */
function registerClientRoutes(app: FastifyInstance, { workspaces }: AccountantWorkspaceDeps) {
  app.get('/api/v1/workspaces/:id/clients', async (req, reply) => {
    const caller = callerOf(req);
    if (!caller) return unauthenticated(req, reply);
    const params = WorkspaceParams.safeParse(req.params);
    if (!params.success) return workspaceNotFound(req, reply);
    const outcome = await workspaces.withClients(caller, (c) => c.list(caller, params.data.id));
    return send(req, reply, outcome);
  });

  app.post('/api/v1/workspaces/:id/clients', async (req, reply) => {
    const caller = callerOf(req);
    if (!caller) return unauthenticated(req, reply);
    const params = WorkspaceParams.safeParse(req.params);
    if (!params.success) return workspaceNotFound(req, reply);
    const body = CreateClientBody.safeParse(req.body);
    const outcome = await workspaces.withClients(caller, async (c) =>
      body.success ? c.create(caller, params.data.id, body.data) : validationFailed,
    );
    return send(req, reply, outcome);
  });

  app.post('/api/v1/workspaces/:id/clients/:taxpayerId/invite', async (req, reply) => {
    const caller = callerOf(req);
    if (!caller) return unauthenticated(req, reply);
    const params = ClientParams.safeParse(req.params);
    if (!params.success) return clientNotFound(req, reply);
    const body = InviteClientBody.safeParse(req.body);
    const { id, taxpayerId } = params.data;
    const outcome = await workspaces.withClients(caller, async (c) =>
      body.success ? c.invite(caller, id, taxpayerId, body.data.email) : validationFailed,
    );
    return send(req, reply, outcome);
  });

  for (const action of ['archive', 'unarchive'] as const) {
    app.post(`/api/v1/workspaces/:id/clients/:taxpayerId/${action}`, async (req, reply) => {
      const caller = callerOf(req);
      if (!caller) return unauthenticated(req, reply);
      const params = ClientParams.safeParse(req.params);
      if (!params.success) return clientNotFound(req, reply);
      const body = EmptyBody.safeParse(req.body ?? {});
      const { id, taxpayerId } = params.data;
      const outcome = await workspaces.withClients(caller, async (c) =>
        body.success ? c[action](caller, id, taxpayerId) : validationFailed,
      );
      return send(req, reply, outcome);
    });
  }

  app.get('/api/v1/workspaces/:id/clients/:taxpayerId/export', async (req, reply) => {
    const caller = callerOf(req);
    if (!caller) return unauthenticated(req, reply);
    const params = ClientParams.safeParse(req.params);
    if (!params.success) return clientNotFound(req, reply);
    const { id, taxpayerId } = params.data;
    const outcome = await workspaces.withClients(caller, (c) => c.export(caller, id, taxpayerId));
    return send(req, reply, outcome);
  });
}

/**
 * The managed client's claim (AC06): public (no session, no CSRF token), passed to identity, which checks the mailed
 * code and the address. No address, code or password is logged.
 */
function registerClaimRoute(app: FastifyInstance, claims: ClientClaimService) {
  app.post('/api/v1/auth/client-claims/accept', async (req, reply) => {
    const body = ClientClaimBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const channel = consentChannel(req.headers['x-client-platform']);
    return send(req, reply, await claims.claim({ ...body.data, channel }));
  });
}

/** Into a managed client's case and back: the custodian exchange kept next to the session (as PV10 acting). */
function registerSwitchRoutes(app: FastifyInstance, { workspaces }: AccountantWorkspaceDeps) {
  app.post('/api/v1/workspaces/:id/clients/:taxpayerId/switch', async (req, reply) => {
    const caller = callerOf(req);
    if (!caller || !req.auth) return unauthenticated(req, reply);
    const params = ClientParams.safeParse(req.params);
    if (!params.success) return clientNotFound(req, reply);
    const body = EmptyBody.safeParse(req.body ?? {});
    const session = req.auth.session;
    if (!body.success || !session) {
      // the flag comes first: off, the route does not exist whatever was sent
      const refusal = body.success ? sessionRequired : validationFailed;
      return send(req, reply, await workspaces.withClients(caller, async () => refusal));
    }
    const { id, taxpayerId } = params.data;
    const outcome = await workspaces.switchTo(caller, session, id, taxpayerId);
    if (outcome.ok) req.log.info({ userId: caller.userId }, 'acting as custodian of a client');
    return send(req, reply, outcome);
  });

  app.post('/api/v1/workspaces/switch-back', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const body = EmptyBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    if (req.auth.session) await workspaces.switchBack(req.auth.session.id);
    reply.header('cache-control', 'no-store');
    return reply.code(204).send();
  });
}

/**
 * The accountant's workspaces (AC10) under `/api/v1/workspaces`. The firm switcher (`/api/v1/me/firms`,
 * `/api/v1/me/active-firm`) stays: it chooses which firm the next token names (`ws`); these routes read the workspaces
 * (own and firms) and work inside one with the caller's own token. Only the client switch changes which token the case
 * routes use. Under `/api/v1`, so a person reaches them whatever workspace the token names now.
 */
export function registerAccountantWorkspaceRoutes(
  app: FastifyInstance,
  deps: AccountantWorkspaceDeps,
): void {
  registerDirectoryRoutes(app, deps);
  registerClientRoutes(app, deps);
  registerSwitchRoutes(app, deps);
  if (deps.claims) registerClaimRoute(app, deps.claims);
}
