import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { FirmParams } from '../schemas/portal.js';
import type { PortalService } from '../services/portal.js';
import { portalCallerOf } from './portalContext.js';
import { passThrough, problem, upstreamFailure } from './problem.js';

/** Seconds a branding answer may be kept (practice-service keeps it public for as long). */
const BRANDING_MAX_AGE = 300;

async function sendBranding(
  req: FastifyRequest,
  reply: FastifyReply,
  portal: PortalService,
  firmId: string,
  cache: string,
) {
  try {
    const outcome = await portal.branding(firmId);
    if (!outcome.ok) return passThrough(req, reply, outcome.response);
    return reply.code(200).header('cache-control', cache).send(outcome.value);
  } catch (e) {
    return upstreamFailure(req, reply, e);
  }
}

/**
 * AF27 (flag `firm.portal_branding` in practice-service; off: 404): the firm's display name, accent colour and logo.
 * `/api/portal/v1/branding` for a signed-in contact (the firm of their token), and `/api/v1/portal-branding/{firmId}`
 * without a session for the invitation landing (`?firm=` of the invitation link): the firm's public face only.
 */
export function registerPortalBrandingRoutes(app: FastifyInstance, portal: PortalService): void {
  app.get('/api/portal/v1/branding', async (req, reply) =>
    sendBranding(req, reply, portal, portalCallerOf(req).claims.firmId, 'private, max-age=60'),
  );
}

/** The invitation landing's read (bff.yaml): no session, so outside the portal module and its gate. */
export function registerPublicBrandingRoute(app: FastifyInstance, portal: PortalService): void {
  app.get('/api/v1/portal-branding/:firmId', async (req, reply) => {
    const params = FirmParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return sendBranding(
      req,
      reply,
      portal,
      params.data.firmId,
      `public, max-age=${BRANDING_MAX_AGE}`,
    );
  });
}
