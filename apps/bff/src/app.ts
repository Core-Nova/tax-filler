import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from './appDeps.js';
import {
  type AuthParts,
  registerAuthHook,
  registerCorsHook,
  registerErrorHandlers,
  registerOnSendHook,
  registerTraceHooks,
} from './appHooks.js';
import { type AppContext, destroySession } from './appShared.js';
import { sessionCookieName } from './config.js';
import { registerClientVersionCheck } from './clientVersion.js';
import { bearerClients } from './bearerPolicy.js';
import { registerAccountRoutes } from './routes/account.js';
import { registerAccountantProfileRoutes } from './routes/accountantProfile.js';
import { registerAccountantWorkspaceRoutes } from './routes/accountantWorkspaces.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerApprovalLinkRoutes } from './routes/approvalLinks.js';
import { registerBootstrapRoute } from './routes/bootstrap.js';
import { registerCalendarLinkRoute } from './routes/calendar.js';
import { registerEmailUnsubscribeRoutes } from './routes/emailUnsubscribe.js';
import { registerCaseDeletionRoutes } from './routes/caseDeletion.js';
import { registerCaseDocumentRoutes } from './routes/caseDocumentRoutes.js';
import { registerCaseHistoryRoutes } from './routes/caseHistory.js';
import { registerCaseRoutes } from './routes/caseRoutes.js';
import { registerCorrectionRoutes } from './routes/corrections.js';
import { registerDeepHealthRoute } from './routes/deepHealth.js';
import { registerDelegationRoutes } from './routes/delegation.js';
import { registerDocumentRequestRoutes } from './routes/documentRequests.js';
import { registerBrokerImportRoutes } from './routes/brokerImport.js';
import { BrokerImportService } from './services/brokerImport.js';
import { registerEstimateRoutes } from './routes/estimate.js';
import { registerFinishRoutes } from './routes/finish.js';
import { registerFirmRoutes } from './routes/firm.js';
import { type RefreshSessionNow, registerFirmInviteRoutes } from './routes/firmInvite.js';
import { registerFlagRoutes } from './routes/flags.js';
import { registerHandoffRoutes } from './routes/handoff.js';
import { registerPlanRoutes } from './routes/plans.js';
import { registerHelpSupportRoutes } from './routes/helpSupport.js';
import { registerJurisdictionRoutes } from './routes/jurisdictions.js';
import { registerLegalRoutes } from './routes/legal.js';
import { registerMetricsRoute } from './routes/metrics.js';
import { registerAccountNotificationRoutes } from './routes/notificationRoutes.js';
import {
  registerDocumentTypeRoute,
  registerFirmDocumentTypeRoute,
} from './routes/documentTypes.js';
import { registerObligationRoutes } from './routes/obligations.js';
import { registerAdvanceTaxRoutes } from './routes/advanceTax.js';
import { registerPasswordResetRoutes } from './routes/passwordReset.js';
import { registerPortalRoutes } from './routes/portal.js';
import { registerPublicBrandingRoute } from './routes/portalBranding.js';
import { registerPortalInviteRoutes } from './routes/portalInvite.js';
import { registerQuestionnaireRoutes } from './routes/questionnaire.js';
import { registerJourneyRoutes } from './routes/journey.js';
import { registerPublicPageRoutes } from './routes/publicPage.js';
import { registerReturnPortalRoutes } from './routes/returnPortal.js';
import { registerSignInRoutes } from './routes/signIn.js';
import { loggedRequest } from './logging/requestLog.js';
import { fastifyTrustProxy } from './trustProxy.js';
import { BootstrapService } from './services/bootstrap.js';
import { registerVersionRoute } from './routes/version.js';
import { ownBuildInfo } from './services/systemVersions.js';
import { registerWorkspaceRoutes } from './routes/workspaces.js';
import { registerSecurityHeaders } from './securityHeaders.js';
import { SingleFlightSessionRefresher, oidcRenewer, sessionRenewer } from './sessionRefresh.js';
import { endSessionsOf, randomId } from './session.js';
import { NO_ERROR_REPORTER } from './services/errorReporting.js';

export type { Deps } from './appDeps.js';

/** The Fastify instance with the request logger, id generation and body limit the BFF runs with. */
function createFastify(deps: Deps): FastifyInstance {
  const { config } = deps;
  return Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // never log credentials or cookies
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        remove: true,
      },
      serializers: { req: loggedRequest },
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(incoming)
        ? incoming
        : randomId(16);
    },
    bodyLimit: 1024 * 1024,
    // behind the gateway the caller's address is in X-Forwarded-For; the estimate limit uses it
    trustProxy: fastifyTrustProxy(config.TRUST_PROXY),
  });
}

function createContext(deps: Deps, app: FastifyInstance): AppContext {
  const { config } = deps;
  return {
    app,
    deps,
    config,
    store: deps.store,
    oidc: deps.oidc,
    filing: deps.filing,
    documents: deps.documents,
    now: deps.now ?? Date.now,
    cookieName: sessionCookieName(config),
    cookieOptions: {
      httpOnly: true,
      secure: config.COOKIE_SECURE,
      sameSite: 'lax' as const,
      path: '/',
    },
    idleSeconds: config.SESSION_IDLE_MINUTES * 60,
    maxMs: config.SESSION_MAX_HOURS * 3600 * 1000,
  };
}

/** The routes a deployment may leave out; each exists only when its dependency was given. */
async function registerOptionalRoutes(ctx: AppContext, renewSession: RefreshSessionNow) {
  const { app, deps, config, store } = ctx;
  // after the authentication hook: its own hook swaps in the acting token on case routes (finish and prepare too, so before them)
  if (deps.delegation) registerDelegationRoutes(app, deps.delegation);
  if (deps.firm) registerFirmRoutes(app, deps.firm);
  if (deps.firm) registerCalendarLinkRoute(app, deps.firm.records);
  if (deps.notifications) registerAccountNotificationRoutes(app, deps.notifications);
  if (deps.notifications) registerEmailUnsubscribeRoutes(app, deps.notifications);
  if (deps.firmInvite) registerFirmInviteRoutes(app, deps.firmInvite, renewSession);
  if (deps.portalInvite) registerPortalInviteRoutes(app, deps.portalInvite, renewSession);
  if (deps.workspaces) registerWorkspaceRoutes(app, deps.workspaces, renewSession);
  if (deps.accountantWorkspaces) registerAccountantWorkspaceRoutes(app, deps.accountantWorkspaces);
  if (deps.handoff) registerHandoffRoutes(app, deps.handoff);
  if (deps.plans) registerPlanRoutes(app, deps.plans);
  if (deps.approvalLinks) registerApprovalLinkRoutes(app, deps.approvalLinks);
  if (deps.portal) registerPortalRoutes(app, deps.portal, deps.portalLive);
  // after both gates (firm and portal): AF57
  if (deps.portal && deps.questionnaire) registerQuestionnaireRoutes(app, deps.questionnaire);
  if (deps.portal && deps.journey) registerJourneyRoutes(app, deps.journey);
  if (deps.publicPages) registerPublicPageRoutes(app, deps.publicPages);
  if (deps.portal && deps.returns) registerReturnPortalRoutes(app, deps.returns);
  if (deps.portal) registerPublicBrandingRoute(app, deps.portal);
  if (deps.flags) registerFlagRoutes(app, deps.flags);
  registerBootstrapRoute(
    app,
    new BootstrapService({
      maxSessionMs: ctx.maxMs,
      acting: deps.delegation?.acting,
      flags: deps.flags,
      firm: deps.firm?.account,
      portal: deps.portal,
    }),
  );
  if (deps.admin) await registerAdminRoutes(app, config, deps.admin);
  if (deps.finish) registerFinishRoutes(app, deps.finish);
  if (deps.documentRequests) registerDocumentRequestRoutes(app, deps.documentRequests);
  if (deps.brokerImport)
    registerBrokerImportRoutes(app, new BrokerImportService(ctx.filing, deps.brokerImport));
  if (deps.caseHistory) registerCaseHistoryRoutes(app, deps.caseHistory);
  if (deps.corrections) registerCorrectionRoutes(app, deps.corrections);
  if (deps.caseDeletion) registerCaseDeletionRoutes(app, deps.caseDeletion);
  if (deps.jurisdictions) registerJurisdictionRoutes(app, deps.jurisdictions, deps.packUi);
  if (deps.obligations) registerObligationRoutes(app, deps.obligations);
  if (deps.advanceTax) registerAdvanceTaxRoutes(app, deps.advanceTax);
  if (deps.documentTypes) registerDocumentTypeRoute(app, deps.documentTypes);
  if (deps.documentTypes && deps.firm) registerFirmDocumentTypeRoute(app, deps.documentTypes);
  if (deps.estimate) registerEstimateRoutes(app, deps.estimate);
  if (deps.analytics) registerAnalyticsRoutes(app, deps.analytics);
  if (deps.legal) registerLegalRoutes(app, deps.legal);
  if (deps.helpSupport) registerHelpSupportRoutes(app, deps.helpSupport);
  if (deps.accountantProfile) registerAccountantProfileRoutes(app, deps.accountantProfile);
  if (deps.account) {
    registerAccountRoutes(app, {
      ...deps.account,
      endAllSessions: async (req, reply) => {
        if (req.auth) await endSessionsOf(store, req.auth.userId);
        await destroySession(ctx, reply, req.auth?.session?.id);
      },
      endSessionsOf: async (userId, sid) => {
        await endSessionsOf(store, userId, sid);
      },
    });
  }
  registerPasswordResetRoutes(app, ctx.oidc);
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = createFastify(deps);
  const ctx = createContext(deps, app);
  const { config, store, oidc, now, idleSeconds } = ctx;

  await app.register(cookie);

  registerTraceHooks(app);
  registerMetricsRoute(app); // OP01: GET /metrics, not routed publicly
  registerCorsHook(app, config);

  // a client older than the minimum gets 426 before sign-in and routing (PV16)
  if (deps.flags) registerClientVersionCheck(app, deps.flags);

  registerSecurityHeaders(app, { https: config.COOKIE_SECURE });
  registerOnSendHook(app);

  // one refresh per session at a time (here and across replicas), see sessionRefresh.ts
  const refresher = deps.refresher ?? new SingleFlightSessionRefresher(store, { idleSeconds, now });
  const renewTokens = oidcRenewer(oidc, now);
  const auth: AuthParts = {
    refresher,
    renewTokens,
    bearerAllowed: bearerClients(config.BEARER_CLIENT_IDS),
  };
  registerAuthHook(ctx, auth);

  app.get('/api/v1/health', async () => ({ status: 'UP' }));
  if (deps.deepHealth) registerDeepHealthRoute(app, deps.deepHealth); // OP19: through a service's database
  registerVersionRoute(app, deps.buildInfo ?? (() => ownBuildInfo(deps.config)));
  await registerOptionalRoutes(ctx, sessionRenewer(refresher, store, renewTokens, idleSeconds));

  registerSignInRoutes(ctx);
  registerCaseRoutes(ctx);
  registerCaseDocumentRoutes(ctx);
  registerErrorHandlers(app, deps.errorReporter ?? NO_ERROR_REPORTER);

  return app;
}
