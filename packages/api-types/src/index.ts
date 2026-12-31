/**
 * Types generated from every contract in contracts/openapi. The top-level names (`components`, `paths`,
 * `Case`, ...) are the client BFF (bff.yaml); each other contract is a namespace (`IdentityApi.components`,
 * `FilingApi.paths`, ...). Firm workspace aliases are in ./firm.ts.
 */
import type { components } from './generated/bff.js';

export type { components, operations, paths } from './generated/bff.js';
export type * as AccountingApi from './generated/accounting.js';
export type * as AdminApi from './generated/admin.js';
export type * as AuditApi from './generated/audit.js';
export type * as BffFirmApi from './generated/bff-firm.js';
export type * as BillingApi from './generated/billing.js';
export type * as ComplianceApi from './generated/compliance.js';
export type * as ConversationApi from './generated/conversation.js';
export type * as DocumentApi from './generated/document.js';
export type * as FilingApi from './generated/filing.js';
export type * as IdentityApi from './generated/identity.js';
export type * as InsightsApi from './generated/insights.js';
export type * as NotificationApi from './generated/notification.js';
export type * as PracticeApi from './generated/practice.js';
export type * as SubmissionApi from './generated/submission.js';
export type * as TaxEngineApi from './generated/tax-engine.js';
export type * as WorkApi from './generated/work.js';
export type * from './firm.js';

type Schemas = components['schemas'];

export type Me = Schemas['Me'];
/** A person's own notification settings, push devices and in-app notices (`/api/v1/notifications`, O06). */
export type AccountNotificationPreferences = Schemas['AccountNotificationPreferences'];
export type AccountNotificationPreferencesUpdate = Schemas['AccountNotificationPreferencesUpdate'];
/** E-mail per category and its change (`/api/v1/notifications/email-preferences`, U11). */
export type AccountEmailPreferences = Schemas['AccountEmailPreferences'];
export type AccountEmailPreferencesUpdate = Schemas['AccountEmailPreferencesUpdate'];
export type AccountNotificationDevice = Schemas['AccountNotificationDevice'];
export type AccountNotificationDevices = Schemas['AccountNotificationDevices'];
export type AccountNotificationControls = Schemas['AccountNotificationControls'];
export type AccountNotificationMute = Schemas['AccountNotificationMute'];
export type ClientFlags = Schemas['ClientFlags'];
export type Bootstrap = Schemas['Bootstrap'];
/** A firm or client portal the person can open: one entry of the workspace switcher. */
export type Workspace = Schemas['Workspace'];
export type Problem = Schemas['Problem'];
/** Why the permission check refused (contracts/permissions/catalogue.yaml `denyReasons`). */
export type DenyReason = Schemas['DenyReason'];
/** The `code` of a 403: a deny reason or the BFF's own `csrf_token_invalid`. */
export type ForbiddenCode = Schemas['ForbiddenCode'];
/** A server text per language (CY19): BCP-47 tag to text, in the rule pack's languages (`bg` and `en` for BG). */
export type LocalText = Schemas['LocalText'];
/** @deprecated The name before CY19; use {@link LocalText}. */
export type Localized = LocalText;
export type EditTarget = Schemas['EditTarget'];
export type Case = Schemas['Case'];
/** The jurisdictions a person may start a return in, and the default (`GET /api/v1/jurisdictions`, CY17). */
export type Jurisdictions = Schemas['Jurisdictions'];
export type LegalDocument = Schemas['LegalDocument'];
/** The accountant terms and the data processing addendum (V46): what was accepted and what is missing. */
export type AcceptedDocument = Schemas['AcceptedDocument'];
export type LegalAcceptance = Schemas['LegalAcceptance'];
export type LegalAcceptances = Schemas['LegalAcceptances'];
export type PackUi = Schemas['PackUi'];
/** One served pack of that list: country, tax year, status, currency and languages. */
export type PackJurisdiction = Schemas['PackJurisdiction'];
/** The registry of document types, and where a person keeps a document (TX21). */
export type DocumentTypesPage = Schemas['DocumentTypesPage'];
export type DocumentTypeInfo = Schemas['DocumentTypeInfo'];
export type DocumentTypeGroup = Schemas['DocumentTypeGroup'];
export type DocumentPlacement = Schemas['DocumentPlacement'];
/** "My obligations" (TX20): the questions of the short profile and what the answers mean. */
export type ObligationQuestions = Schemas['ObligationQuestions'];
export type ObligationQuestion = Schemas['ObligationQuestion'];
export type ObligationAmountHint = Schemas['ObligationAmountHint'];
export type PersonObligationsRequest = Schemas['PersonObligationsRequest'];
export type PersonObligations = Schemas['PersonObligations'];
export type PersonObligation = Schemas['PersonObligation'];
export type PersonObligationPenalty = Schemas['PersonObligationPenalty'];
export type ObligationDate = Schemas['ObligationDate'];
/** The quarterly advance tax of a person (TX23): what the form asks, what is sent and what comes back. */
export type AdvanceTaxLayout = Schemas['AdvanceTaxLayout'];
export type AdvanceTaxKind = Schemas['AdvanceTaxKind'];
export type AdvanceTaxInput = Schemas['AdvanceTaxInput'];
export type AdvanceTaxQuarterInput = Schemas['AdvanceTaxQuarterInput'];
export type AdvanceTaxResult = Schemas['AdvanceTaxResult'];
export type AdvanceTaxQuarter = Schemas['AdvanceTaxQuarter'];
export type AdvanceTaxLine = Schemas['AdvanceTaxLine'];
export type AdvanceTaxGroup = Schemas['AdvanceTaxGroup'];
export type AdvanceTaxCell = Schemas['AdvanceTaxCell'];
export type AdvanceTaxSums = Schemas['AdvanceTaxSums'];
export type RuleFinding = Schemas['RuleFinding'];
export type RuleDueDate = Schemas['RuleDueDate'];
export type RuleNote = Schemas['RuleNote'];
export type SavedOutcome = Schemas['SavedOutcome'];
/** Document requests of the accountant network (N12). */
export type DocumentRequest = Schemas['DocumentRequest'];
export type DocumentRequestItem = Schemas['DocumentRequestItem'];
export type DocumentRequestList = Schemas['DocumentRequestList'];
export type DocumentRequestCreate = Schemas['DocumentRequestCreate'];
/** History, compare and restore of a case (PV19). */
export type CaseTimeline = Schemas['CaseTimeline'];
export type TimelineEntry = Schemas['TimelineEntry'];
export type VersionComparison = Schemas['VersionComparison'];
/** Corrective returns (PV20): the correction side of a case and the rule pack's window of its year. */
export type CorrectionState = Schemas['CorrectionState'];
export type CorrectionWindow = Schemas['CorrectionWindow'];
export type AnswerDiff = Schemas['AnswerDiff'];
export type FormRowDiff = Schemas['FormRowDiff'];
export type RestoreRequest = Schemas['RestoreRequest'];
export type RestoreResponse = Schemas['RestoreResponse'];
export type AccountSessions = Schemas['AccountSessions'];
export type SignInMethods = Schemas['SignInMethods'];
export type LinkStart = Schemas['LinkStart'];
export type AppReturn = Schemas['AppReturn'];
export type Consents = Schemas['Consents'];
export type ConsentPurpose = Schemas['ConsentPurpose'];
export type ConsentDecisionRequest = Schemas['ConsentDecisionRequest'];
export type DataAccessPage = Schemas['DataAccessPage'];
export type DataAccessEntry = Schemas['DataAccessEntry'];
export type HomeView = Schemas['HomeView'];
export type MissingPage = Schemas['MissingPage'];
export type Review = Schemas['Review'];
export type ReviewLine = Schemas['ReviewLine'];
export type Preparation = Schemas['Preparation'];
export type PrepareResult = Schemas['PrepareResult'];
export type InterviewResponse = Schemas['InterviewResponse'];
/** The interview step and its parts; `Question.type` and `Outcome.reason` are open strings. */
export type InterviewStep = Schemas['InterviewStep'];
export type InterviewQuestion = Schemas['Question'];
export type InterviewOption = Schemas['Option'];
export type InterviewBlock = Schemas['BlockState'];
export type InterviewOutcome = Schemas['Outcome'];
export type InterviewBlockPage = Schemas['BlockPage'];
export type AnswerValue = Schemas['AnswerValue'];
export type AnswerMap = Schemas['AnswerMap'];
/** Your details (`/cases/{id}/details`): what is stored, what documents suggest, and the body to save. */
export type DetailsResponse = Schemas['DetailsResponse'];
export type DetailsFields = Schemas['DetailsFields'];
export type PutDetailsRequest = Schemas['PutDetailsRequest'];
export type DetailsChild = Schemas['Child'];
export type DetailsSpouse = Schemas['Spouse'];
export type DetailsHomeAddress = Schemas['HomeAddress'];
/** Document fields, stored values and proposals; titles and labels are `LocalText`. */
export type DocumentFieldDefinition = Schemas['DocumentField'];
export type DocumentFieldOption = Schemas['DocumentFieldOption'];
export type DocumentFields = Schemas['DocumentFields'];
export type DocumentValues = Schemas['DocumentValues'];
export type DocumentText = Schemas['DocumentText'];
export type FoundValue = Schemas['FoundValue'];
export type ProposalWarning = Schemas['Warning'];
export type ProposalField = Proposal['fields'][number];
export type RequiredDocument = Schemas['RequiredDocument'];
export type DocumentStatus = Schemas['DocumentStatus'];
export type Document = Schemas['Document'];
export type DocumentsPage = Schemas['DocumentsPage'];
export type CreateDocument = Schemas['CreateDocument'];
export type UploadTicket = Schemas['UploadTicket'];
export type Proposal = Schemas['Proposal'];
/** K19: a broker CSV import (one document per row), a refused file's issues and the bulk confirm's answer. */
export type BrokerImport = Schemas['BrokerImport'];
export type BrokerCsvIssue = Schemas['BrokerCsvIssue'];
export type ConfirmManyResult = Schemas['ConfirmManyResult'];
export type EstimateRequest = Schemas['EstimateRequest'];
export type EstimateResponse = Schemas['EstimateResponse'];

/** `X-Client-Platform` values; a 426 problem has `code` `client_update_required` (type-only: the client keeps its own literals). */
export type ClientPlatform = 'ios' | 'android' | 'web';
