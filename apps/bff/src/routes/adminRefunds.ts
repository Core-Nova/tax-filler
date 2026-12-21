import type { FastifyInstance } from 'fastify';
import {
  AccountParams,
  PurchaseParams,
  RefundPageQuery,
  RefundPaymentBody,
} from '../schemas/adminRefunds.js';
import type { AdminRefundsService } from '../services/adminRefunds.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/**
 * `/api/admin/plan-refunds` and `/api/admin/accounts/{accountId}/plan-purchases*` (V40): paid-plan refunds waiting to
 * be paid back by hand, one account's purchases, and recording a refund paid, for the holders of `plans.refunds`
 * (ADMIN; checked here and again in billing-service). CSRF is checked by the admin session hook on the POST.
 */
export function registerAdminRefundRoutes(
  app: FastifyInstance,
  refunds: AdminRefundsService,
): void {
  app.get('/api/admin/plan-refunds', async (req, reply) => {
    const query = RefundPageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => refunds.waiting(principal(req.admin), query.data));
  });

  app.get('/api/admin/accounts/:accountId/plan-purchases', async (req, reply) => {
    const params = AccountParams.safeParse(req.params);
    const query = RefundPageQuery.safeParse(req.query);
    if (!params.success || !query.success) return invalid(req, reply);
    const { accountId } = params.data;
    return forward(req, reply, () =>
      refunds.ofAccount(principal(req.admin), accountId, query.data),
    );
  });

  app.post(
    '/api/admin/accounts/:accountId/plan-purchases/:id/refund-payment',
    async (req, reply) => {
      const params = PurchaseParams.safeParse(req.params);
      const body = RefundPaymentBody.safeParse(req.body);
      if (!params.success || !body.success) return invalid(req, reply);
      const { accountId, id } = params.data;
      return forward(req, reply, () =>
        refunds.recordPaid(principal(req.admin), accountId, id, body.data.reference),
      );
    },
  );
}
