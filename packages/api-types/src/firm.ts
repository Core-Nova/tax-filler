/**
 * Friendly names for the firm workspace (contracts/openapi/bff-firm.yaml and the record `*Data` shapes of
 * practice, work, conversation, compliance and billing). Names that the client BFF also has get a `Firm` prefix.
 */
import type { components as BffFirm } from './generated/bff-firm.js';
import type { components as Billing } from './generated/billing.js';
import type { components as Compliance } from './generated/compliance.js';
import type { components as Conversation } from './generated/conversation.js';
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
export type FirmSettings = Firm['Firm'];
export type FirmScreen = Firm['Screen'];
export type FirmSearchResult = Firm['SearchResult'];
export type Checklist = Firm['Checklist'];
export type ChecklistItem = Firm['ChecklistItem'];
export type ChecklistInput = Firm['ChecklistInput'];
export type FirmComment = Firm['Comment'];
export type FirmCommentInput = Firm['CommentInput'];
export type FirmCommentPage = Firm['CommentPage'];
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
export type InvoiceData = Billing['schemas']['InvoiceData'];
export type InvoiceLine = Billing['schemas']['InvoiceLine'];
export type ExtraWorkData = Billing['schemas']['ExtraWorkData'];
