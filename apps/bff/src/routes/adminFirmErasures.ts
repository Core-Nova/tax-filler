import type { FastifyInstance } from 'fastify';
import { ErasureId, ErasureStatusQuery } from '../schemas/firmErasure.js';
import type { AdminFirmErasuresService } from '../services/adminFirmErasures.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/** `/api/admin/firm-erasures*` (V48): reading only, for SUPPORT and ADMIN. There is no route that changes anything. */
export function registerAdminFirmErasureRoutes(
  app: FastifyInstance,
  erasures: AdminFirmErasuresService,
): void {
  app.get('/api/admin/firm-erasures', async (req, reply) => {
    const query = ErasureStatusQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => erasures.list(principal(req.admin), query.data.status));
  });

  app.get('/api/admin/firm-erasures/:id', async (req, reply) => {
    const params = ErasureId.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    return forward(req, reply, () => erasures.get(principal(req.admin), params.data.id));
  });
}
