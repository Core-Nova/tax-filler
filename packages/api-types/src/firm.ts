/**
 * Friendly names for the firm workspace (contracts/openapi/bff-firm.yaml and the record `*Data` shapes of
 * practice, work, conversation, compliance and billing). Names that the client BFF also has get a `Firm` prefix.
 */
import type { components as BffFirm } from './generated/bff-firm.js';
import type { components as Billing } from './generated/billing.js';
import type { components as Compliance } from './generated/compliance.js';
import type { components as Conversation } from './generated/conversation.js';
import type { components as Document } from './generated/document.js';
import type { components as Practice } from './generated/practice.js';
import type { components as Work } from './generated/work.js';

type Firm = BffFirm['schemas'];

export type RecordEnvelope = Firm['RecordEnvelope'];
export type RecordPage = Firm['RecordPage'];
export type RecordType = Firm['RecordType'];
export type RecordStatus = Firm['Status'];
export type RecordAction = Firm['Action'];
export type RecordLock = Firm['Lock'];
export type LockReason = Firm['LockReason'];
export type TransitionRequest = Firm['TransitionRequest'];
export type HistoryPage = Firm['HistoryPage'];
export type HistoryLine = Firm['HistoryLine'];
export type BulkRequest = Firm['BulkRequest'];
export type BulkResult = Firm['BulkResult'];
export type Money = Firm['Money'];
export type ConflictProblem = Firm['ConflictProblem'];
export type FirmDenyProblem = Firm['DenyProblem'];
export type FirmMe = Firm['Me'];
export type FirmRoleMatrix = Firm['FirmRoleMatrix'];
export type FirmRoleColumn = Firm['FirmRoleColumn'];
export type FirmPermissionGroup = Firm['FirmPermissionGroup'];
export type FirmSettings = Firm['Firm'];
export type FirmScreen = Firm['Screen'];
export type FirmSearchResult = Firm['SearchResult'];
export type FirmClientRail = Firm['ClientRail'];
export type Checklist = Firm['Checklist'];
export type ChecklistItem = Firm['ChecklistItem'];
export type ChecklistInput = Firm['ChecklistInput'];
export type FirmComment = Firm['Comment'];
export type FirmCommentInput = Firm['CommentInput'];
export type FirmCommentPage = Firm['CommentPage'];
export type NotificationPreferences = Firm['NotificationPreferences'];
export type FirmTemplate = Firm['FirmTemplate'];
export type FirmTemplateContent = Firm['FirmTemplateContent'];
export type FirmTemplateItem = Firm['FirmTemplateItem'];
export type FirmTemplateInput = Firm['FirmTemplateInput'];
export type FirmTemplateEdit = Firm['FirmTemplateEdit'];
export type FirmTemplateList = Firm['FirmTemplateList'];
export type FirmTemplateFields = Firm['FirmTemplateFields'];
export type FirmTemplateUses = Firm['FirmTemplateUses'];
export type FirmTemplateVersion = Firm['FirmTemplateVersion'];
export type FirmTemplateUseInput = Firm['FirmTemplateUseInput'];
export type FirmTemplatePreviewInput = Firm['FirmTemplatePreviewInput'];
export type FirmRenderedTemplate = Firm['FirmRenderedTemplate'];
export type FirmAppliedTemplate = Firm['FirmAppliedTemplate'];
export type FirmDraftMailInput = Firm['FirmDraftMailInput'];
export type NotificationPreferencesUpdate = Firm['NotificationPreferencesUpdate'];
export type NotificationSetting = Firm['NotificationSetting'];
export type NotificationDevice = Firm['NotificationDevice'];
export type NotificationControls = Firm['NotificationControls'];
export type NotificationMute = Firm['NotificationMute'];
export type NotificationMuteRequest = Firm['NotificationMuteRequest'];
export type NotificationFirmDefaults = Firm['NotificationFirmDefaults'];
export type NotificationFirmDefaultsUpdate = Firm['NotificationFirmDefaultsUpdate'];
export type NotificationDevices = Firm['NotificationDevices'];
export type NotificationInbox = Firm['NotificationInbox'];
export type AccessLogPage = Firm['AccessLogPage'];
export type AccessLogEntry = Firm['AccessLogEntry'];
/** AF28: a client group's export and its offboarding checklist. */
export type ClientExport = Firm['ClientExport'];
export type ClientOffboarding = Firm['ClientOffboarding'];
export type PenaltyView = Firm['PenaltyView'];
export type PenaltyRule = Firm['PenaltyRule'];
/** AF52: the record kinds with their statuses and the firm's automation rules (Firm → Workflows). */
export type WorkflowsView = Firm['WorkflowsView'];
export type WorkflowKind = Firm['WorkflowKind'];
export type WorkflowStatus = Firm['WorkflowStatus'];
export type WorkflowTransition = Firm['WorkflowTransition'];
export type WorkflowRule = Firm['WorkflowRule'];
export type AmlAnswers = Firm['AmlAnswers'];
export type AmlCheckInput = Firm['AmlCheckInput'];
export type AmlOwnerInput = Firm['AmlOwnerInput'];
export type PaymentInput = Firm['PaymentInput'];
export type PortalHome = Firm['PortalHome'];
export type PortalTodo = Firm['PortalTodo'];

/** A record whose `data` is its own `*Data` shape: `FirmRecord<JobData>`. */
export type FirmRecord<D> = Omit<RecordEnvelope, 'data'> & { data: D };

export type ClientGroupData = Practice['schemas']['ClientGroupData'];
export type EntityData = Practice['schemas']['EntityData'];
export type ContactData = Practice['schemas']['ContactData'];
export type EngagementData = Practice['schemas']['EngagementData'];
export type ProposalData = Practice['schemas']['ProposalData'];
export type PoaData = Practice['schemas']['PoaData'];
export type KepData = Practice['schemas']['KepData'];
export type JobData = Work['schemas']['JobData'];
export type TaskData = Work['schemas']['TaskData'];
export type DeadlineData = Work['schemas']['DeadlineData'];
export type RequestData = Work['schemas']['RequestData'];
export type MeetingData = Work['schemas']['MeetingData'];
export type ApprovalData = Work['schemas']['ApprovalData'];
export type TimeEntryData = Work['schemas']['TimeEntryData'];
export type TimesheetData = Work['schemas']['TimesheetData'];
export type TriageItemData = Conversation['schemas']['TriageItemData'];
export type MailData = Conversation['schemas']['MailData'];
export type TemplateData = Conversation['schemas']['TemplateData'];
export type AmlFileData = Compliance['schemas']['AmlFileData'];
export type FileData = Document['schemas']['FileData'];
export type FileFolder = Document['schemas']['Folder'];
export type FileKind = Document['schemas']['FileKind'];
/** AF41: a bank statement read from a firm file, and the SAF-T readiness check (flags firm.bank_import, firm.bookkeeping_bridges). */
export type FileStatement = Firm['FileStatement'];
export type BankStatement = Firm['BankStatement'];
export type BankTransaction = Firm['BankTransaction'];
export type SaftReadinessRequest = Firm['SaftReadinessRequest'];
export type SaftReadiness = Firm['SaftReadiness'];
export type SaftPhase = Firm['SaftPhase'];
/** AF41d: matches between the firm's own bank statement lines and its open invoices (flag billing.statement_matching). */
export type StatementMatch = Firm['StatementMatch'];
export type StatementMatchList = Firm['StatementMatchList'];
export type StatementImport = Firm['StatementImport'];
export type StatementImportList = Firm['StatementImportList'];
export type StatementMatchingSettings = Firm['StatementMatchingSettings'];
export type NraLetterData = Work['schemas']['NraLetterData'];
export type IntakeFormData = Practice['schemas']['IntakeFormData'];
export type InvoiceData = Billing['schemas']['InvoiceData'];
export type InvoiceLine = Billing['schemas']['InvoiceLine'];
export type ExtraWorkData = Billing['schemas']['ExtraWorkData'];
/** TX16: the ready-made services, what adding them made, a client's suggestions and work started on a date. */
export type ServiceCatalogue = Firm['FirmServiceCatalogue'];
export type CatalogueService = Firm['FirmCatalogueService'];
export type CatalogueServiceDetail = Firm['FirmCatalogueServiceDetail'];
export type AddServicesResult = Firm['FirmAddServicesResult'];
export type ServiceSuggestions = Firm['FirmServiceSuggestions'];
export type StartWorkRequest = Firm['FirmStartWorkRequest'];
export type StartedWork = Firm['FirmStartedWork'];
export type JobTemplateData = Work['schemas']['JobTemplateData'];
/** TX15: the deadlines of a year with those a person decides on. */
export type DeadlineGeneration = Firm['FirmDeadlineGeneration'];
export type ConditionalDeadline = Firm['FirmConditionalDeadline'];
/** TX19: registrations and certificates and their kinds. */
export type RegistrationTypes = Firm['FirmRegistrationTypes'];
export type RegistrationType = Firm['FirmRegistrationType'];
export type RegistrationTerm = Firm['FirmRegistrationTerm'];
export type RegistrationData = Work['schemas']['RegistrationData'];
