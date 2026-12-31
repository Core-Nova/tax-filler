import type { Config } from './config.js';
import type { BuildInfo } from './models/version.js';
import type { OidcClient } from './oidc.js';
import type { Session, SessionStore } from './session.js';
import type { SessionRefresher } from './sessionRefresh.js';
import type { AdminDeps } from './routes/admin.js';
import type { FinishDeps } from './routes/finish.js';
import type { AccountDeps } from './routes/account.js';
import type { DelegationDeps } from './routes/delegation.js';
import type { FirmDeps } from './routes/firm.js';
import type { FirmInviteDeps } from './routes/firmInvite.js';
import type { PortalInviteDeps } from './routes/portalInvite.js';
import type { WorkspaceDeps } from './routes/workspaces.js';
import type { AccountantWorkspaceDeps } from './routes/accountantWorkspaces.js';
import type { ApprovalLinkDeps } from './routes/approvalLinks.js';
import type { HandoffDeps } from './routes/handoff.js';
import type { PortalLiveDeps } from './routes/portalChat.js';
import type { CaseDeletionService } from './services/caseDeletion.js';
import type { CaseHistoryService } from './services/caseHistory.js';
import type { CorrectionService } from './services/corrections.js';
import type { DocumentRequestService } from './services/documentRequests.js';
import type { AccountantProfileService } from './services/accountants.js';
import type { RecordProxy } from './services/records.js';
import type { LegalService } from './services/legal.js';
import type { PlansService } from './services/plans.js';
import type { HelpSupportService } from './services/helpSupport.js';
import type { EstimateService } from './services/estimate.js';
import type { ProductAnalyticsService } from './services/productAnalytics.js';
import type { JurisdictionsService } from './services/jurisdictions.js';
import type { DocumentTypesService } from './services/documentTypes.js';
import type { ObligationsService } from './services/obligations.js';
import type { AdvanceTaxService } from './services/advanceTax.js';
import type { PackUiService } from './services/packUi.js';
import type { ClientFlagService } from './services/flags.js';
import type { PortalService } from './services/portal.js';
import type { QuestionnaireService } from './services/questionnaire.js';
import type { JourneyDeps } from './routes/journey.js';
import type { PublicPageDeps } from './routes/publicPage.js';
import type { ReturnPortalDeps } from './routes/returnPortal.js';
import type { DocumentClient, FilingClient } from './upstream.js';
import type { BrokerImportClient } from './clients/brokerImport.js';
import type { ErrorReporter } from './services/errorReporting.js';
import type { DeepHealthDeps } from './routes/deepHealth.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Present when the caller has a valid cookie session or bearer token. */
    auth?: {
      userId: string;
      roles: string[];
      via: 'cookie' | 'bearer';
      /** Access token to present to internal services. Never sent to the browser. */
      token: string;
      session?: Session;
      /** Set on case routes while an accountant acts for a client: `token` is then the exchanged one (PV10). */
      acting?: { grantId: string; clientUserId: string };
    };
  }
}

export interface Deps {
  config: Config;
  store: SessionStore;
  oidc: OidcClient;
  filing: FilingClient;
  documents: DocumentClient;
  /** Evaluates the client feature flags; when absent `/api/v1/flags` does not exist. */
  flags?: ClientFlagService;
  /** This BFF's own build for `GET /version`; defaults to the TAXFILLER_* environment variables. */
  buildInfo?: () => BuildInfo;
  /** The admin panel's sign-in and proxies; when absent `/api/admin` does not exist. */
  admin?: AdminDeps;
  /** Details, to finish, review, prepare and the prepared PDF; when absent those routes do not exist. */
  finish?: FinishDeps;
  /** Document requests of the accountant network (N12); when absent those routes do not exist. */
  documentRequests?: DocumentRequestService;
  /** The broker CSV import and the bulk confirm (K19, flag `documents.broker_csv`); when absent those routes do not exist. */
  brokerImport?: BrokerImportClient;
  /** History, compare and restore of a case (PV19); when absent those routes do not exist. */
  caseHistory?: CaseHistoryService;
  /** Corrective returns (PV20); when absent those routes do not exist. */
  corrections?: CorrectionService;
  /** `DELETE /api/v1/cases/{id}` (V49); absent in older wiring, then the route does not exist. */
  caseDeletion?: CaseDeletionService;
  /** The jurisdictions a person may start a return in (CY17); when absent `/api/v1/jurisdictions` does not exist. */
  jurisdictions?: JurisdictionsService;
  /** The country wording of a pack's screens (CY18); when absent `/api/v1/jurisdictions/:country/:year/ui` does not exist. */
  packUi?: PackUiService;
  /** "My obligations" (TX20); when absent the two obligation routes under `/api/v1/jurisdictions` do not exist. */
  obligations?: ObligationsService;
  /** The quarterly advance tax of a person (TX23); when absent the two advance-tax routes under `/api/v1/jurisdictions` do not exist. */
  advanceTax?: AdvanceTaxService;
  /** The registry of document types (TX21); when absent `/api/v1/document-types` and its firm twin do not exist. */
  documentTypes?: DocumentTypesService;
  /** The public legal texts (V08); when absent `/api/v1/legal` does not exist. */
  legal?: LegalService;
  /** Help articles and the person's own support requests (OP08); when absent those routes do not exist. */
  helpSupport?: HelpSupportService;
  /** The anonymous estimate (rate limited); when absent `/api/v1/estimate` does not exist. */
  estimate?: EstimateService;
  /** OP03: page views by route template; when absent `/api/analytics/view` does not exist. */
  analytics?: ProductAnalyticsService;
  /** Sessions, "Download my data" and account deletion; when absent those routes do not exist. */
  account?: Omit<AccountDeps, 'endAllSessions' | 'endSessionsOf'>;
  /** The person's own accountant profile and its verification (N01); when absent those routes do not exist. */
  accountantProfile?: AccountantProfileService;
  /** Invitations, grants and "acting as" a client (PV10); when absent those routes do not exist. */
  delegation?: DelegationDeps;
  /** The person's own notification settings, push devices and in-app notices (O06); when absent those routes do not exist. */
  notifications?: RecordProxy;
  /** The firm workspace `/api/firm/v1` (AX13): screens, me, firm and records; when absent those routes do not exist. */
  firm?: FirmDeps;
  /** Joining a firm with an invitation code (AX04); when absent that route does not exist. */
  firmInvite?: FirmInviteDeps;
  portalInvite?: PortalInviteDeps;
  /** The workspace switcher (the person's firms and client portals, the active one); when absent those routes do not exist. */
  workspaces?: WorkspaceDeps;
  /** The accountant's workspaces (AC10): directory, slots, managed clients and the custodian switch. */
  accountantWorkspaces?: AccountantWorkspaceDeps;
  /** The desktop-to-phone document hand-off (flag `documents.qr_handoff`); when absent those routes do not exist. */
  handoff?: HandoffDeps;
  /** Paid plans and the online withdrawal (V14, flag `billing.withdrawal`); when absent those routes do not exist. */
  plans?: PlansService;
  /** Client approval by one-time link (AC07, flag `accountant.client_approval_link`); when absent those routes do not exist. */
  approvalLinks?: ApprovalLinkDeps;
  /** The client portal `/api/portal/v1` (AX13 slice B); when absent those routes do not exist. */
  portal?: PortalService;
  /** AF15: the portal's live chat (chat state and, with NATS, the portal event stream). */
  portalLive?: PortalLiveDeps;
  /** AF57: a firm's client's questionnaire (portal) and the firm's read of it; needs `portal` (and `firm` for the read). */
  questionnaire?: QuestionnaireService;
  /** AF59, AF61: the journey stepper, powers of attorney to sign, news consent and the Notifications page; needs `portal`. */
  journey?: JourneyDeps;
  /** AF56: a firm's public page, the sign-up from it and joining from it (bff.yaml); when absent those routes do not exist. */
  publicPages?: PublicPageDeps;
  /** AF58, AF60: the return's documents and the return itself in the portal; needs `portal`. */
  returns?: ReturnPortalDeps;
  /** Where the logger writes (tests capture it); standard output when absent. */
  logStream?: NodeJS.WritableStream;
  /** Keeps access tokens fresh; defaults to in-process single flight (production adds the Redis lock). */
  refresher?: SessionRefresher;
  now?: () => number;
  /** Limit for the filing-service lookup when listing documents (default 2000 ms). */
  proposalTimeoutMs?: number;
  /** OP01: reports the error handler's unexpected 500s to GlitchTip; the no-op reporter when absent. */
  errorReporter?: ErrorReporter;
  /** OP19: the synthetic check through a service's database; when absent `/api/v1/health/deep` does not exist. */
  deepHealth?: DeepHealthDeps;
}
