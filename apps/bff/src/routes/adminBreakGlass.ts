import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  BreakGlassCaseParams,
  BreakGlassDecisionParams,
  BreakGlassIdParam,
  BreakGlassRequestBody,
} from '../schemas/breakGlass.js';
import type { BreakGlassService, StaffCaller } from '../services/breakGlass.js';
import type { Session } from '../session.js';
import { forward, invalid } from './problem.js';

/** The caller of a break-glass route (the admin authentication hook has run, so the session exists). */
function caller(req: FastifyRequest): StaffCaller {
  const session = (req.admin as { session: Session }).session;
  return { sessionId: session.id, token: session.accessToken, roles: session.roles };
}

/** Support's side: request, my requests, open, the open session, end early (PV13b). */
function registerSupportRoutes(app: FastifyInstance, breakGlass: BreakGlassService): void {
  app.post('/api/admin/break-glass', async (req, reply) => {
    const body = BreakGlassRequestBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () => breakGlass.request(caller(req), body.data));
  });

  app.get('/api/admin/break-glass/mine', async (req, reply) =>
    forward(req, reply, () => breakGlass.mine(caller(req))),
  );

  app.get('/api/admin/break-glass/active', async (req, reply) =>
    forward(req, reply, () => breakGlass.active(caller(req))),
  );

  app.post('/api/admin/break-glass/:id/open', async (req, reply) => {
    const params = BreakGlassIdParam.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    return forward(req, reply, () => breakGlass.open(caller(req), params.data.id));
  });

  app.post('/api/admin/break-glass/:id/end', async (req, reply) => {
    const params = BreakGlassIdParam.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    return forward(req, reply, () => breakGlass.end(caller(req), params.data.id));
  });
}

/** The read-only case view through the break-glass token held in the BFF. */
function registerReadRoutes(app: FastifyInstance, breakGlass: BreakGlassService): void {
  app.get('/api/admin/break-glass/:id/cases', async (req, reply) => {
    const params = BreakGlassIdParam.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    return forward(req, reply, () => breakGlass.read(caller(req), params.data.id, 'cases'));
  });

  const reads = [
    ['', 'case'],
    ['/answers', 'answers'],
    ['/documents', 'documents'],
  ] as const;
  for (const [suffix, what] of reads) {
    app.get(`/api/admin/break-glass/:id/cases/:caseId${suffix}`, async (req, reply) => {
      const params = BreakGlassCaseParams.safeParse(req.params);
      if (!params.success) return invalid(req, reply);
      const { id, caseId } = params.data;
      return forward(req, reply, () => breakGlass.read(caller(req), id, what, caseId));
    });
  }
}

/** `/api/admin/break-glass*` (PV13b): support's emergency access and the admins' approval queue. */
export function registerAdminBreakGlassRoutes(
  app: FastifyInstance,
  breakGlass: BreakGlassService,
): void {
  registerSupportRoutes(app, breakGlass);
  registerReadRoutes(app, breakGlass);

  app.get('/api/admin/break-glass/pending', async (req, reply) =>
    forward(req, reply, () => breakGlass.pending(caller(req))),
  );

  app.post('/api/admin/break-glass/:id/:decision', async (req, reply) => {
    const params = BreakGlassDecisionParams.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    const { id, decision } = params.data;
    return forward(req, reply, () => breakGlass.decide(caller(req), id, decision));
  });
}
