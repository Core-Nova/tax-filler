import type { FastifyInstance } from 'fastify';
import {
  PackDecisionParams,
  PackIdParam,
  PackStatusBody,
  PublishReleasedBody,
  PublishUploadBody,
  UPLOAD_BODY_LIMIT,
} from '../schemas/adminPacks.js';
import type { AdminPacksService } from '../services/adminPacks.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/**
 * `/api/admin/packs*` (CY07): tax-engine's pack registry for role ADMIN (checked here and again upstream). Changing
 * routes carry the CSRF token like every admin route; the upload route takes a larger body (a base64 zip).
 */
export function registerAdminPackRoutes(app: FastifyInstance, packs: AdminPacksService): void {
  app.get('/api/admin/packs', async (req, reply) =>
    forward(req, reply, () => packs.registry(principal(req.admin))),
  );

  app.post('/api/admin/packs/releases', async (req, reply) => {
    const body = PublishReleasedBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () => packs.publishReleased(principal(req.admin), body.data));
  });

  app.post('/api/admin/packs/uploads', { bodyLimit: UPLOAD_BODY_LIMIT }, async (req, reply) => {
    const body = PublishUploadBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () => packs.publishUpload(principal(req.admin), body.data));
  });

  app.post('/api/admin/packs/:packId/status', async (req, reply) => {
    const params = PackIdParam.safeParse(req.params);
    const body = PackStatusBody.safeParse(req.body);
    if (!params.success || !body.success) return invalid(req, reply);
    return forward(req, reply, () =>
      packs.requestStatus(principal(req.admin), params.data.packId, body.data),
    );
  });

  app.post('/api/admin/packs/changes/:changeId/:decision', async (req, reply) => {
    const params = PackDecisionParams.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    const { changeId, decision } = params.data;
    return forward(req, reply, () => packs.decide(principal(req.admin), changeId, decision));
  });
}
