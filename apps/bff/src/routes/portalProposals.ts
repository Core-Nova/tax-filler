import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { PortalIdParams } from '../schemas/portal.js';
import {
  AcceptProposalBody,
  DeclineProposalBody,
  WithdrawContractBody,
} from '../schemas/portalProposals.js';
import { withoutFirmHold } from '../services/firmHold.js';
import type { PortalService } from '../services/portal.js';
import { upstreamOr502 } from './firmContext.js';
import { portalCallerOf } from './portalContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/**
 * A hash of the client's address for the acceptance record (AF32): SHA-256 over the proposal and the address, so the
 * same address does not link two proposals and the address itself is never stored. Hex, 64 characters.
 */
export function addressHash(proposalId: string, ip: string): string {
  return createHash('sha256').update(`${proposalId}|${ip}`).digest('hex');
}

/** V44: the confirmation of a private person's contract and the withdrawal from it. */
function registerContractRoutes(app: FastifyInstance, portal: PortalService): void {
  app.get('/api/portal/v1/proposals/:id/contract', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    reply.header('cache-control', 'no-store');
    return upstreamOr502(req, reply, () =>
      portal.contractCopy(portalCallerOf(req), params.data.id),
    );
  });

  app.post('/api/portal/v1/proposals/:id/withdrawal', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = WithdrawContractBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    reply.header('cache-control', 'no-store');
    return upstreamOr502(req, reply, () =>
      portal.withdrawContract(portalCallerOf(req), params.data.id, body.data),
    );
  });
}

/**
 * AF32 (flag `firm.proposals`, practice-service answers 404 when off): the proposals sent to the contact's client
 * groups, reading one (the first read marks it viewed), its fee-change letter and the letters of a client group,
 * accepting online and declining with a reason. practice-service
 * decides (`portal.read`, `portal.sign`) with the contact's own token; the BFF keeps the client group to the contact's
 * own, bounds the bodies and adds the hash of the caller's address. Registered inside the portal routes.
 */
export function registerProposalRoutes(app: FastifyInstance, portal: PortalService): void {
  registerContractRoutes(app, portal);

  app.get('/api/portal/v1/proposals', async (req, reply) => {
    const caller = portalCallerOf(req);
    const wanted = (req.query as { client?: string } | undefined)?.client;
    const clientId =
      wanted ?? (caller.accesses.length === 1 ? caller.accesses[0]?.clientId : undefined);
    if (!clientId) return problem(req, reply, 400, 'client_required', 'Choose a client');
    if (!caller.accesses.some((a) => a.clientId === clientId)) return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.proposals(caller, clientId));
  });

  app.get('/api/portal/v1/fee-letters', async (req, reply) => {
    const caller = portalCallerOf(req);
    const wanted = (req.query as { client?: string } | undefined)?.client;
    const clientId =
      wanted ?? (caller.accesses.length === 1 ? caller.accesses[0]?.clientId : undefined);
    if (!clientId) return problem(req, reply, 400, 'client_required', 'Choose a client');
    if (!caller.accesses.some((a) => a.clientId === clientId)) return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.feeLetters(caller, clientId));
  });

  app.get('/api/portal/v1/proposals/:id/fee-letter', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.proposalFeeLetter(portalCallerOf(req), params.data.id),
    );
  });

  app.get('/api/portal/v1/proposals/:id', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.proposal(portalCallerOf(req), params.data.id));
  });

  app.post('/api/portal/v1/proposals/:id/accept', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AcceptProposalBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const ipHash = addressHash(params.data.id, req.ip);
    return upstreamOr502(req, reply, async () =>
      withoutFirmHold(
        await portal.acceptProposal(portalCallerOf(req), params.data.id, { ...body.data, ipHash }),
      ),
    );
  });

  app.post('/api/portal/v1/proposals/:id/decline', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = DeclineProposalBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.declineProposal(portalCallerOf(req), params.data.id, body.data.reason),
    );
  });
}
