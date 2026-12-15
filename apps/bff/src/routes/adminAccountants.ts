import type { FastifyInstance } from 'fastify';
import {
  AccountantDecisionBody,
  AccountantDecisionParams,
  AccountantStatusQuery,
} from '../schemas/accountant.js';
import type { AdminAccountantService } from '../services/accountants.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/** `/api/admin/accountants*` (N01): the verification queue (SUPPORT, ADMIN) and the decisions (ADMIN). */
export function registerAdminAccountantRoutes(
  app: FastifyInstance,
  accountants: AdminAccountantService,
): void {
  app.get('/api/admin/accountants', async (req, reply) => {
    const query = AccountantStatusQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => accountants.queue(principal(req.admin), query.data.status));
  });

  app.post('/api/admin/accountants/:userId/:decision', async (req, reply) => {
    const params = AccountantDecisionParams.safeParse(req.params);
    const body = AccountantDecisionBody.safeParse(req.body ?? {});
    if (!params.success || !body.success) return invalid(req, reply);
    const { userId, decision } = params.data;
    return forward(req, reply, () =>
      accountants.decide(principal(req.admin), userId, decision, body.data.reason),
    );
  });
}
