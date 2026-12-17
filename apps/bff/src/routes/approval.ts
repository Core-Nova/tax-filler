import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CaseParams, SendBackBody } from '../schemas/finish.js';
import type { ApprovalService, ApprovalStep } from '../services/approval.js';
import { invalid, problem, problemWith } from './problem.js';

const ifMatchOf = (req: FastifyRequest) =>
  typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;

/** Runs one approval step for the signed-in caller (the acting token when an accountant acts for a client). */
async function runStep(
  req: FastifyRequest,
  reply: FastifyReply,
  approval: ApprovalService,
  step: ApprovalStep,
  note?: string,
) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const outcome = await approval.step(
    { token: req.auth.token },
    params.data.id,
    step,
    ifMatchOf(req),
    note,
  );
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(200).header('cache-control', 'no-store').send(outcome.value);
}

/**
 * Client approval (PV11): send to the client (accountant), approve and send back (the client in person); PV20 adds
 * marking the return filed (the client in person).
 */
export function registerApprovalRoutes(app: FastifyInstance, approval: ApprovalService): void {
  app.post('/api/v1/cases/:id/send-to-client', (req, reply) =>
    runStep(req, reply, approval, 'sendToClient'),
  );
  app.post('/api/v1/cases/:id/approve', (req, reply) => runStep(req, reply, approval, 'approve'));
  // PV20: "I have filed it" (the taxpayer in person; filing-service refuses an acting accountant)
  app.post('/api/v1/cases/:id/mark-filed', (req, reply) =>
    runStep(req, reply, approval, 'markFiled'),
  );
  app.post('/api/v1/cases/:id/send-back', (req, reply) => {
    const body = SendBackBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return runStep(req, reply, approval, 'sendBack', body.data.note);
  });
}
