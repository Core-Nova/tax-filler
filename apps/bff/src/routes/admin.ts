import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import type { AdminAccountantService } from '../services/accountants.js';
import type { AdminPacksService } from '../services/adminPacks.js';
import type { AdminAuditService, AdminTemplatesService } from '../services/adminTemplates.js';
import type { AdminProxyService } from '../services/adminProxy.js';
import type { AdminRefundsService } from '../services/adminRefunds.js';
import type { AdminSessionService } from '../services/adminSession.js';
import type { BreakGlassService } from '../services/breakGlass.js';
import type { AdminHelpSupportService } from '../services/helpSupport.js';
import { registerAdminHelpSupportRoutes } from './adminHelpSupport.js';
import { registerAdminAccountantRoutes } from './adminAccountants.js';
import { registerAdminBreakGlassRoutes } from './adminBreakGlass.js';
import { registerAdminAuditRoutes, registerAdminTemplateRoutes } from './adminTemplates.js';
import { registerAdminPackRoutes } from './adminPacks.js';
import { registerAdminRefundRoutes } from './adminRefunds.js';
import type { AdminFirmErasuresService } from '../services/adminFirmErasures.js';
import { registerAdminFirmErasureRoutes } from './adminFirmErasures.js';
import { adminAuthHook, registerAdminLogin, registerAdminSessionRoutes } from './adminAuth.js';
import { registerAdminFlagRoutes } from './adminFlags.js';
import { registerAdminGate } from './adminGate.js';
import type { SystemVersionsService } from '../services/systemVersions.js';
import { registerAdminSystemRoutes } from './adminSystem.js';
import { registerAdminUsageRoutes } from './adminUsage.js';
import { registerAdminUserRoutes } from './adminUsers.js';

/** What the admin routes need: the sign-in/session service and the proxy to the upstream admin APIs. */
export interface AdminDeps {
  sessions: AdminSessionService;
  proxy: AdminProxyService;
  /** The System page's collector (PV22); when absent the route does not exist. */
  versions?: SystemVersionsService;
  /** Accountant verification (N01); when absent those routes do not exist. */
  accountants?: AdminAccountantService;
  /** Break-glass (PV13b); when absent those routes do not exist. */
  breakGlass?: BreakGlassService;
  /** The tax-engine pack registry (CY07); when absent those routes do not exist. */
  packs?: AdminPacksService;
  /** E-mail templates (X18); when absent those routes do not exist. */
  templates?: AdminTemplatesService;
  /** What staff did (X18); when absent that route does not exist. */
  audit?: AdminAuditService;
  /** Help articles and the support inbox (OP08); when absent those routes do not exist. */
  helpSupport?: AdminHelpSupportService;
  /** Paid-plan refunds paid back by hand (V40); when absent those routes do not exist. */
  refunds?: AdminRefundsService;
  /** Firm and client group deletions, read only (V48); when absent those routes do not exist. */
  erasures?: AdminFirmErasuresService;
}

/** Registers `/api/admin/**`: origin gate, sign-in, then the routes that need an admin session. */
export async function registerAdminRoutes(
  app: FastifyInstance,
  config: Config,
  admin: AdminDeps,
): Promise<void> {
  registerAdminGate(app, config);
  registerAdminLogin(app, config, admin.sessions);
  await app.register(async (scope) => {
    scope.addHook('preHandler', adminAuthHook(config, admin.sessions));
    registerAdminSessionRoutes(scope, config, admin.sessions);
    registerAdminFlagRoutes(scope, admin.proxy);
    registerAdminUserRoutes(scope, admin.proxy);
    registerAdminUsageRoutes(scope, admin.proxy);
    if (admin.versions) registerAdminSystemRoutes(scope, admin.versions);
    if (admin.accountants) registerAdminAccountantRoutes(scope, admin.accountants);
    if (admin.breakGlass) registerAdminBreakGlassRoutes(scope, admin.breakGlass);
    if (admin.packs) registerAdminPackRoutes(scope, admin.packs);
    if (admin.templates) registerAdminTemplateRoutes(scope, admin.templates);
    if (admin.audit) registerAdminAuditRoutes(scope, admin.audit);
    if (admin.helpSupport) registerAdminHelpSupportRoutes(scope, admin.helpSupport);
    if (admin.refunds) registerAdminRefundRoutes(scope, admin.refunds);
    if (admin.erasures) registerAdminFirmErasureRoutes(scope, admin.erasures);
  });
}
