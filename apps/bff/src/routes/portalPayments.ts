import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { IdempotencyKey } from '../schemas/firm.js';
import { PortalIdParams } from '../schemas/portal.js';
import { ChargeBody, SavePaymentMethodBody } from '../schemas/portalPayments.js';
import type { PortalService } from '../services/portal.js';
import { upstreamOr502 } from './firmContext.js';
import { portalCallerOf } from './portalContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/**
 * AF40: the client group's saved payment methods (a card, a direct-debit mandate) and paying an invoice with a saved
 * card. billing-service decides (`portal.read`, `portal.pay`) and its flags (`billing.saved_methods`,
 * `billing.direct_debit`) answer 404 when off; the BFF bounds shapes, keeps the client group to the contact's own and
 * needs an `Idempotency-Key` on a charge (the provider's idempotency key too). Registered inside the portal routes, so
 * the portal gate runs first.
 */
export function registerPaymentMethodRoutes(app: FastifyInstance, portal: PortalService): void {
  app.get('/api/portal/v1/payment-methods', async (req, reply) =>
    upstreamOr502(req, reply, () => portal.paymentMethods(portalCallerOf(req))),
  );

  app.post('/api/portal/v1/payment-methods', async (req, reply) => {
    const body = SavePaymentMethodBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const caller = portalCallerOf(req);
    if (!caller.accesses.some((a) => a.clientId === body.data.clientId))
      return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.savePaymentMethod(caller, body.data));
  });

  app.delete('/api/portal/v1/payment-methods/:id', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.removePaymentMethod(portalCallerOf(req), params.data.id),
    );
  });

  app.post('/api/portal/v1/invoices/:id/charges', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = ChargeBody.safeParse(req.body);
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    if (!body.success || !key.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.chargeInvoice(
        portalCallerOf(req),
        params.data.id,
        body.data.paymentMethodId,
        key.data,
      ),
    );
  });

  app.get('/api/portal/v1/invoices/:id/attempts', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.paymentAttempts(portalCallerOf(req), params.data.id),
    );
  });
}
