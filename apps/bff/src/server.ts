import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { HttpExportClient, HttpIdentityAccountClient } from './clients/account.js';
import { HttpDataAccessClient } from './clients/dataAccess.js';
import { HttpIdentityDelegationClient } from './clients/delegation.js';
import { HttpIdentityFirmInviteClient } from './clients/firmInvite.js';
import { HttpIdentityPortalInviteClient } from './clients/portalInvite.js';
import { RedisHandoffStore } from './handoffStore.js';
import { FirmInviteService } from './services/firmInvite.js';
import { PortalInviteService } from './services/portalInvite.js';
import { HttpIdentityWorkspaceClient } from './clients/workspaces.js';
import { WorkspaceService } from './services/workspaces.js';
import {
  HttpBillingSlotsClient,
  HttpIdentityManagedClientsClient,
  HttpIdentityWorkspaceDirectoryClient,
} from './clients/accountantWorkspaces.js';
import {
  AccountantWorkspaceService,
  ClientClaimService,
  IdentityManagedClients,
} from './services/accountantWorkspaces.js';
import { HandoffService } from './services/handoff.js';
import { PlansService } from './services/plans.js';
import { ApprovalLinkService } from './services/approvalLinks.js';
import {
  HttpFilingApprovalLinkClient,
  HttpIdentityApprovalLinksClient,
} from './clients/approvalLinks.js';
import { HttpAdminFlagsClient } from './clients/adminFlags.js';
import { HttpAdminUsageClient } from './clients/adminUsage.js';
import { HttpVersionClient } from './clients/version.js';
import { HttpDependencyHealthClient } from './clients/deepHealth.js';
import { DeepHealthService } from './services/deepHealth.js';
import { SystemVersionsService, ownBuildInfo } from './services/systemVersions.js';
import { HttpEstimateClient } from './clients/estimate.js';
import { HttpLegalClient } from './clients/legal.js';
import { LegalService } from './services/legal.js';
import { HttpJurisdictionsClient } from './clients/jurisdictions.js';
import { HttpDocumentTypesClient } from './clients/documentTypes.js';
import { HttpObligationsClient } from './clients/obligations.js';
import { HttpAdvanceTaxClient } from './clients/advanceTax.js';
import { HttpPackUiClient } from './clients/packUi.js';
import { HttpCaseDeletionClient } from './clients/caseDeletion.js';
import { HttpCaseHistoryClient } from './clients/caseHistory.js';
import { HttpCorrectionsClient } from './clients/corrections.js';
import { HttpDocumentRequestClient } from './clients/documentRequests.js';
import { HttpBrokerImportClient } from './clients/brokerImport.js';
import { HttpFinishFilingClient } from './clients/finishFiling.js';
import { HttpRecordUpstream } from './clients/records.js';
import { NatsFirmBus } from './clients/natsBus.js';
import { RedisPortalAccessStore } from './clients/portalAccessStore.js';
import { HttpSubmissionClient } from './clients/submission.js';
import { HttpAccountantClient } from './clients/accountants.js';
import { HttpIdentityAdminClient } from './clients/identityAdmin.js';
import { HttpAdminAuditClient } from './clients/adminAudit.js';
import { HttpAdminPacksClient } from './clients/adminPacks.js';
import { HttpAdminTemplatesClient } from './clients/adminTemplates.js';
import { HttpAdminRefundsClient } from './clients/adminRefunds.js';
import { HttpAdminFirmErasuresClient } from './clients/adminFirmErasures.js';
import { AdminFirmErasuresService } from './services/adminFirmErasures.js';
import { HttpPlansClient } from './clients/plans.js';
import { HttpAdminHelpSupportClient, HttpHelpSupportClient } from './clients/helpSupport.js';
import { AdminHelpSupportService, HelpSupportService } from './services/helpSupport.js';
import { HttpBreakGlassClient, HttpBreakGlassReader } from './clients/breakGlass.js';
import { RedisBreakGlassStore } from './clients/breakGlassStore.js';
import { AdminPacksService } from './services/adminPacks.js';
import { AdminAuditService, AdminTemplatesService } from './services/adminTemplates.js';
import { AdminRefundsService } from './services/adminRefunds.js';
import { BreakGlassService } from './services/breakGlass.js';
import { HttpOidcClient, adminOidcSettings } from './oidc.js';
import { AccountService } from './services/account.js';
import { AccountantProfileService, AdminAccountantService } from './services/accountants.js';
import { AccountExportService } from './services/accountExport.js';
import { DataAccessService } from './services/dataAccess.js';
import { ActingService, DelegationService } from './services/delegation.js';
import { AdminProxyService } from './services/adminProxy.js';
import { AdminSessionService } from './services/adminSession.js';
import { buildClientFlagService } from './services/flags.js';
import { EstimateService } from './services/estimate.js';
import { JurisdictionsService } from './services/jurisdictions.js';
import { DocumentTypesService } from './services/documentTypes.js';
import { ObligationsService } from './services/obligations.js';
import { AdvanceTaxService } from './services/advanceTax.js';
import { PackUiService } from './services/packUi.js';
import { ApprovalService } from './services/approval.js';
import { CaseDeletionService } from './services/caseDeletion.js';
import { CaseHistoryService } from './services/caseHistory.js';
import { CorrectionService } from './services/corrections.js';
import { DocumentRequestService } from './services/documentRequests.js';
import { FinishService } from './services/finish.js';
import { FirmAccountService } from './services/firmAccount.js';
import { FirmScreenService } from './services/firmScreens.js';
import { RecordProxy } from './services/records.js';
import { ClientAccessCheck, PortalChatAccess } from './services/eventAccess.js';
import { ChatStateService } from './services/chatState.js';
import { PORTAL_EVENT_SUBJECTS, portalEventsOf } from './models/firmEvents.js';
import { FirmEventHub } from './services/firmEvents.js';
import { PortalService } from './services/portal.js';
import { QUESTIONNAIRE_FLAG } from './models/questionnaire.js';
import { QuestionnaireService } from './services/questionnaire.js';
import { JourneyService } from './services/journey.js';
import { PortalNoticeService } from './services/portalNotices.js';
import { PublicPageService } from './services/publicPage.js';
import { ReturnPortalService } from './services/returnPortal.js';
import { HomeService } from './services/home.js';
import { PrepareService } from './services/prepare.js';
import { RedisRateLimiter } from './rateLimit.js';
import { RedisSessionStore } from './session.js';
import { RedisRefreshLock, SingleFlightSessionRefresher } from './sessionRefresh.js';
import { configureDownstream } from './clients/downstream.js';
import { downstreamSettings } from './clients/downstreamConfig.js';
import { HttpDocumentClient, HttpFilingClient } from './upstream.js';
import {
  NO_TELEMETRY,
  configureTelemetry,
  startTelemetry,
  telemetrySettings,
} from './telemetry.js';
import { ERROR_REPORTING_FLAG, buildErrorReporter } from './errorReporting.js';
import { JsonLineLogger, type Logger } from './logging/logger.js';
import { buildProductAnalytics } from './productAnalytics.js';
import { PRODUCT_ANALYTICS_FLAG } from './services/productAnalytics.js';

const config = loadConfig();
const logger: Logger = new JsonLineLogger();
// C20: OpenTelemetry traces only when OTEL_EXPORTER_OTLP_ENDPOINT (or ..._TRACES_ENDPOINT) is set
const tracingSettings = telemetrySettings(config);
const tracing = tracingSettings ? startTelemetry(tracingSettings) : NO_TELEMETRY;
configureTelemetry(tracing);
configureDownstream(downstreamSettings(config, (entry) => logger.warn(entry)));
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, enableReadyCheck: true });
const flags = await buildClientFlagService(config, (msg) => logger.warn({ msg }));
// OP01: GlitchTip reports only with ERROR_TRACKING_DSN set (empty by default) and while ops.error_reporting is on
const errorReporter = buildErrorReporter(config, {
  enabled: () => flags.enabled(ERROR_REPORTING_FLAG),
  log: (entry) => logger.warn(entry),
});
// a crash is reported on a best-effort basis: the monitor does not change Node's behaviour (the process still exits)
process.on('uncaughtExceptionMonitor', (error) => {
  errorReporter.report(error, { kind: 'unhandled' }).catch(() => undefined);
});
const finishFiling = new HttpFinishFilingClient(config.FILING_URL);
const submission = new HttpSubmissionClient(config.SUBMISSION_URL);
const refreshLock = new RedisRefreshLock(redis);
const limiter = new RedisRateLimiter(redis);
const adminStore = new RedisSessionStore(redis, 'bffadmin:');
const store = new RedisSessionStore(redis);
const identityDelegation = new HttpIdentityDelegationClient(config.IDENTITY_INTERNAL_URL, {
  clientId: config.CLIENT_ID,
  clientSecret: config.CLIENT_SECRET,
});
// the firm services by owner name (RECORD_OWNERS); insights only serves the composed screens
const firmUpstream = new HttpRecordUpstream({
  identity: config.IDENTITY_INTERNAL_URL,
  practice: config.PRACTICE_URL,
  work: config.WORK_URL,
  conversation: config.CONVERSATION_URL,
  compliance: config.COMPLIANCE_URL,
  billing: config.BILLING_URL,
  accounting: config.ACCOUNTING_URL,
  document: config.DOCUMENT_URL,
  insights: config.INSIGHTS_URL,
  notification: config.NOTIFICATION_URL,
  audit: config.AUDIT_URL,
  taxengine: config.TAX_ENGINE_URL,
  filing: config.FILING_URL,
});
// the firm event stream and the portal access projection read NATS; the BFF starts without it and connects later
const hub = new FirmEventHub(
  new ClientAccessCheck(firmUpstream, {
    timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS,
    ttlMs: config.FIRM_EVENT_ACCESS_TTL_SECONDS * 1000,
  }),
  { bufferSize: 200, bufferMs: 5 * 60_000 },
);
// AF15, AF58: the portal's stream (`chat.changed`, `request.changed` of the contact's own client groups) from the same
// NATS events
const portalHub = new FirmEventHub(new PortalChatAccess(), {
  bufferSize: 200,
  bufferMs: 5 * 60_000,
  subjects: PORTAL_EVENT_SUBJECTS,
  eventsOf: portalEventsOf,
});
const portalAccess = new RedisPortalAccessStore(redis);
let bus: NatsFirmBus | undefined;
if (config.NATS_URL) {
  const log = (entry: object) => logger.warn(entry);
  void NatsFirmBus.connect(config.NATS_URL, log, {
    user: config.NATS_USER,
    password: config.NATS_PASSWORD,
  })
    .then(async (connected) => {
      bus = connected;
      await hub.listen(connected);
      await portalHub.listen(connected);
      await connected.consumePortalAccess((event) => portalAccess.apply(event));
    })
    .catch((e: unknown) => log({ msg: 'nats unavailable', err: (e as Error).name }));
}
// one acting service: a grant (PV10) and a custodian switch (AC10) share the session's acting context
const acting = new ActingService(identityDelegation, store, {
  idleSeconds: config.SESSION_IDLE_MINUTES * 60,
  now: Date.now,
  custodian: identityDelegation,
});
// identity's managed clients of a workspace and their public claim (AC06)
const managedClients = new HttpIdentityManagedClientsClient(config.IDENTITY_INTERNAL_URL);
/** A client flag for this person, through the flag client (off when the registry does not have it). */
const flagOn = async (flag: string, userId: string, roles: string[]) =>
  (await flags.forSubject({ userId, roles })).flags[flag] === true;
const questionnaire = new QuestionnaireService(firmUpstream, identityDelegation, {
  enabled: (userId, roles) => flagOn(QUESTIONNAIRE_FLAG, userId, roles),
});

const returnPortal = new ReturnPortalService(firmUpstream, {
  timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS,
});

const app = await buildApp({
  config,
  store,
  errorReporter,
  // OP19: the synthetic check reads identity-service's health, its database included
  deepHealth: {
    service: new DeepHealthService(new HttpDependencyHealthClient(config.IDENTITY_INTERNAL_URL)),
    limiter,
  },
  refresher: new SingleFlightSessionRefresher(new RedisSessionStore(redis), {
    idleSeconds: config.SESSION_IDLE_MINUTES * 60,
    lock: refreshLock,
  }),
  oidc: new HttpOidcClient(config),
  filing: new HttpFilingClient(config.FILING_URL),
  documents: new HttpDocumentClient(config.DOCUMENT_URL),
  flags,
  finish: {
    finish: new FinishService(finishFiling, submission),
    prepare: new PrepareService(finishFiling, submission),
    home: new HomeService(finishFiling),
    approval: new ApprovalService(finishFiling),
  },
  documentRequests: new DocumentRequestService(new HttpDocumentRequestClient(config.FILING_URL)),
  brokerImport: new HttpBrokerImportClient(config.DOCUMENT_URL, config.FILING_URL),
  caseHistory: new CaseHistoryService(new HttpCaseHistoryClient(config.FILING_URL)),
  corrections: new CorrectionService(new HttpCorrectionsClient(config.FILING_URL)),
  caseDeletion: new CaseDeletionService(new HttpCaseDeletionClient(config.FILING_URL)),
  accountantProfile: new AccountantProfileService(
    new HttpAccountantClient(config.IDENTITY_INTERNAL_URL),
  ),
  account: {
    account: new AccountService(
      new HttpIdentityAccountClient(config.IDENTITY_INTERNAL_URL),
      config.IDENTITY_ISSUER,
    ),
    export: new AccountExportService(
      new HttpExportClient({
        identity: config.IDENTITY_INTERNAL_URL,
        filing: config.FILING_URL,
        documents: config.DOCUMENT_URL,
        submission: config.SUBMISSION_URL,
        notifications: config.NOTIFICATION_URL,
        support: config.ADMIN_URL,
        billing: config.BILLING_URL,
      }),
      limiter,
      { limit: config.EXPORT_RATE_LIMIT, windowSeconds: config.EXPORT_RATE_WINDOW_SECONDS },
    ),
    dataAccess: new DataAccessService(new HttpDataAccessClient(config.AUDIT_URL)),
  },
  delegation: {
    delegations: new DelegationService(identityDelegation),
    acting,
  },
  firmInvite: {
    invites: new FirmInviteService(new HttpIdentityFirmInviteClient(config.IDENTITY_INTERNAL_URL)),
  },
  portalInvite: {
    invites: new PortalInviteService(
      new HttpIdentityPortalInviteClient(config.IDENTITY_INTERNAL_URL),
    ),
  },
  workspaces: {
    workspaces: new WorkspaceService(new HttpIdentityWorkspaceClient(config.IDENTITY_INTERNAL_URL)),
  },
  accountantWorkspaces: {
    workspaces: new AccountantWorkspaceService(
      new HttpIdentityWorkspaceDirectoryClient(config.IDENTITY_INTERNAL_URL),
      new HttpBillingSlotsClient(config.BILLING_URL),
      acting,
      new IdentityManagedClients(managedClients),
      {
        clientsEnabled: async (userId, roles) =>
          (await flags.forSubject({ userId, roles })).flags['accountant.workspace_clients'] ===
          true,
      },
    ),
    claims: new ClientClaimService(managedClients),
  },
  handoff: {
    handoff: new HandoffService(
      new RedisHandoffStore(redis),
      new HttpFilingClient(config.FILING_URL),
      {
        ttlSeconds: config.HANDOFF_TTL_SECONDS,
        now: Date.now,
        linkBase: `${config.APP_URL}/documents/handoff`,
        enabled: async (userId, roles) =>
          (await flags.forSubject({ userId, roles })).flags['documents.qr_handoff'] === true,
      },
    ),
    limiter,
    limit: config.HANDOFF_RATE_LIMIT,
    windowSeconds: config.HANDOFF_RATE_WINDOW_SECONDS,
  },
  plans: new PlansService(new HttpPlansClient(config.BILLING_URL), {
    enabled: async (userId, roles) =>
      (await flags.forSubject({ userId, roles })).flags['billing.withdrawal'] === true,
  }),
  approvalLinks: {
    links: new ApprovalLinkService({
      identity: new HttpIdentityApprovalLinksClient(config.IDENTITY_INTERNAL_URL),
      filing: new HttpFilingApprovalLinkClient(config.FILING_URL),
      cases: finishFiling,
      submission,
      acting,
      enabled: async (userId, roles) =>
        (await flags.forSubject({ userId, roles })).flags['accountant.client_approval_link'] ===
        true,
    }),
    limiter,
    limit: config.APPROVAL_LINK_RATE_LIMIT,
    windowSeconds: config.APPROVAL_LINK_RATE_WINDOW_SECONDS,
    cookieSecure: config.COOKIE_SECURE,
  },
  notifications: new RecordProxy(firmUpstream),
  firm: {
    records: new RecordProxy(firmUpstream),
    screens: new FirmScreenService(firmUpstream, {
      timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS,
      log: (entry) => logger.warn({ msg: 'firm screen part failed', ...entry }),
    }),
    account: new FirmAccountService(firmUpstream, config.FIRM_SCREEN_TIMEOUT_MS),
    vatImports: {
      limiter,
      limit: config.VAT_IMPORT_RATE_LIMIT,
      windowSeconds: config.VAT_IMPORT_RATE_WINDOW_SECONDS,
    },
    events: { hub },
  },
  portalLive: {
    chat: new ChatStateService(firmUpstream, config.FIRM_SCREEN_TIMEOUT_MS),
    events: { hub: portalHub },
  },
  // AF57: her own case for the firm; the firm reads it only with the token exchanged under her firm grant
  questionnaire,
  // AF59, AF61: the journey stepper, powers of attorney, news consent and the Notifications page (her own token)
  journey: {
    journey: new JourneyService(
      firmUpstream,
      questionnaire,
      { timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS, enabled: flagOn },
      returnPortal,
    ),
    notices: new PortalNoticeService(firmUpstream, { timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS }),
  },
  // AF58, AF60: the return's documents and the return in the portal (her own token)
  returns: { returns: returnPortal, enabled: flagOn },
  // AF56: a firm's public page and the sign-up from it (tokenless reads; the browser's address to identity)
  publicPages: {
    pages: new PublicPageService(firmUpstream, limiter, {
      timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS,
    }),
    limiter,
  },
  portal: new PortalService(firmUpstream, portalAccess, {
    timeoutMs: config.FIRM_SCREEN_TIMEOUT_MS,
    actionUrls: {
      hosts: config.PAYMENT_ACTION_HOSTS,
      allowLocalHttp: config.FLAGS_ENVIRONMENT === 'dev',
    },
  }),
  jurisdictions: new JurisdictionsService(
    new HttpJurisdictionsClient(config.TAX_ENGINE_URL),
    config.JURISDICTIONS_TTL_SECONDS * 1000,
  ),
  packUi: new PackUiService(new HttpPackUiClient(config.TAX_ENGINE_URL)),
  obligations: new ObligationsService(new HttpObligationsClient(config.TAX_ENGINE_URL)),
  advanceTax: new AdvanceTaxService(new HttpAdvanceTaxClient(config.TAX_ENGINE_URL)),
  documentTypes: new DocumentTypesService(
    new HttpDocumentTypesClient(config.DOCUMENT_URL),
    // the same limit as the pack registry: how long a switched flag may take to be seen
    config.JURISDICTIONS_TTL_SECONDS * 1000,
  ),
  legal: new LegalService(new HttpLegalClient(config.IDENTITY_INTERNAL_URL)),
  helpSupport: new HelpSupportService(new HttpHelpSupportClient(config.ADMIN_URL)),
  estimate: new EstimateService(new HttpEstimateClient(config.TAX_ENGINE_URL), limiter, {
    limit: config.ESTIMATE_RATE_LIMIT,
    windowSeconds: config.ESTIMATE_RATE_WINDOW_SECONDS,
  }),
  // OP03: page views go to Umami only with UMAMI_URL and UMAMI_WEBSITE_ID set and while ops.product_analytics is on
  analytics: buildProductAnalytics(config, {
    enabled: () => flags.enabled(PRODUCT_ANALYTICS_FLAG),
    limiter,
  }),
  admin: {
    sessions: new AdminSessionService(
      new HttpOidcClient(config, adminOidcSettings(config)),
      adminStore,
      {
        idleSeconds: config.ADMIN_SESSION_IDLE_MINUTES * 60,
        maxMs: config.ADMIN_SESSION_MAX_HOURS * 3600 * 1000,
        refresher: new SingleFlightSessionRefresher(adminStore, {
          idleSeconds: config.ADMIN_SESSION_IDLE_MINUTES * 60,
          namespace: 'admin',
          lock: refreshLock,
        }),
      },
    ),
    versions: new SystemVersionsService(
      new HttpVersionClient(),
      [
        { name: 'identity-service', baseUrl: config.IDENTITY_INTERNAL_URL },
        { name: 'filing-service', baseUrl: config.FILING_URL },
        { name: 'document-service', baseUrl: config.DOCUMENT_URL },
        { name: 'submission-service', baseUrl: config.SUBMISSION_URL },
        { name: 'notification-service', baseUrl: config.NOTIFICATION_URL },
        { name: 'audit-service', baseUrl: config.AUDIT_URL },
        { name: 'tax-engine', baseUrl: config.TAX_ENGINE_URL },
        { name: 'admin-service', baseUrl: config.ADMIN_URL },
      ],
      config.VERSION_ENVIRONMENT ?? config.FLAGS_ENVIRONMENT,
      () => ownBuildInfo(config),
    ),
    proxy: new AdminProxyService(
      new HttpAdminFlagsClient(config.ADMIN_URL),
      new HttpIdentityAdminClient(config.IDENTITY_ADMIN_URL ?? config.IDENTITY_INTERNAL_URL),
      new HttpAdminUsageClient(config.ADMIN_URL),
    ),
    accountants: new AdminAccountantService(
      new HttpAccountantClient(config.IDENTITY_ADMIN_URL ?? config.IDENTITY_INTERNAL_URL),
    ),
    erasures: new AdminFirmErasuresService(
      new HttpAdminFirmErasuresClient(config.IDENTITY_ADMIN_URL ?? config.IDENTITY_INTERNAL_URL),
    ),
    breakGlass: new BreakGlassService(
      new HttpBreakGlassClient(config.IDENTITY_ADMIN_URL ?? config.IDENTITY_INTERNAL_URL),
      new HttpBreakGlassReader(config.FILING_URL),
      new RedisBreakGlassStore(redis),
    ),
    packs: new AdminPacksService(new HttpAdminPacksClient(config.TAX_ENGINE_URL)),
    templates: new AdminTemplatesService(new HttpAdminTemplatesClient(config.NOTIFICATION_URL)),
    audit: new AdminAuditService(new HttpAdminAuditClient(config.AUDIT_URL)),
    helpSupport: new AdminHelpSupportService(new HttpAdminHelpSupportClient(config.ADMIN_URL)),
    refunds: new AdminRefundsService(new HttpAdminRefundsClient(config.BILLING_URL)),
  },
});

const close = async () => {
  await app.close();
  await bus?.close();
  await tracing.shutdown().catch(() => undefined);
  redis.disconnect();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);

await app.listen({ port: config.PORT, host: config.HOST });
