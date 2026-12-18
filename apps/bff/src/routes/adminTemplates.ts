import type { FastifyInstance } from 'fastify';
import { StaffActionsQuery, TemplateParams } from '../schemas/adminTemplates.js';
import type { AdminAuditService, AdminTemplatesService } from '../services/adminTemplates.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/**
 * `/api/admin/templates*` (X18): notification-service's e-mail templates for role ADMIN (checked here and again upstream).
 * The test send has no body and no address: the service mails the admin's own verified address.
 */
export function registerAdminTemplateRoutes(
  app: FastifyInstance,
  templates: AdminTemplatesService,
): void {
  app.get('/api/admin/templates', async (req, reply) =>
    forward(req, reply, () => templates.list(principal(req.admin))),
  );

  app.get('/api/admin/templates/:name/:locale', async (req, reply) => {
    const params = TemplateParams.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    const { name, locale } = params.data;
    return forward(req, reply, () => templates.preview(principal(req.admin), name, locale));
  });

  app.post('/api/admin/templates/:name/:locale/test-send', async (req, reply) => {
    const params = TemplateParams.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    const { name, locale } = params.data;
    return forward(req, reply, () => templates.testSend(principal(req.admin), name, locale));
  });
}

/** `/api/admin/audit` (X18): what staff did, from audit-service, for role ADMIN. */
export function registerAdminAuditRoutes(app: FastifyInstance, audit: AdminAuditService): void {
  app.get('/api/admin/audit', async (req, reply) => {
    const query = StaffActionsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => audit.staffActions(principal(req.admin), query.data));
  });
}
