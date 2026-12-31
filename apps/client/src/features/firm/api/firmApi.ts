import type { PlannerMoveResult, PlannerWeek } from '../model/plannerTypes';
import type { CreditNoteBody, DebitNoteBody } from '../model/invoiceDocs';

type InvoiceNote =
  { kind: 'credit'; body: CreditNoteBody } | { kind: 'debit'; body: DebitNoteBody };
import type {
  AccessLogPage,
  AmlAnswers,
  AmlCheckInput,
  AmlOwnerInput,
  Checklist,
  FirmClientRail,
  ChecklistItem,
  ClientExport,
  ClientOffboarding,
  FileStatement,
  FirmComment,
  FirmCommentPage,
  FirmMe,
  FirmRoleMatrix,
  FirmScreen,
  FirmSearchResult,
  FirmSettings,
  HistoryPage,
  NotificationControls,
  NotificationDevice,
  NotificationDevices,
  NotificationFirmDefaults,
  NotificationFirmDefaultsUpdate,
  NotificationInbox,
  NotificationPreferences,
  NotificationPreferencesUpdate,
  PaymentInput,
  PenaltyView,
  WorkflowsView,
  RecordEnvelope,
  RecordPage,
  RecordType,
  SaftReadiness,
  SaftReadinessRequest,
  StatementImportList,
  StatementMatch,
  StatementMatchList,
  StatementMatchingSettings,
  TransitionRequest,
} from '@taxfiller/api-types';
import type { FeeLetter } from '../../feeLetter';
import type { AmlDocumentBody } from '../model/confidential';
import type { AmlRetentionBody, AmlRound, HoldReason } from '../model/amlKeeping';
import type { AccessLogFilters } from '../model/accessFilter';
import type { FirmExport } from '../model/firmExport';
import type { Erasure, ErasureRequestBody } from '../model/erasure';
import type {
  AccountMapping,
  AccountMappingRow,
  JournalImport,
  JournalImportPage,
  JournalLinePage,
} from '../model/journal';
import type { FilingAuthority } from '../model/authorities';
import type {
  CalendarMeeting,
  CalendarQuery,
  CalendarView,
  MeetingAnswer,
  MeetingBody,
} from '../model/calendar';
import { type Api, ApiError } from '../../../api/client';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import type { Outcome, Patch } from '../../records';
import type {
  ClientRetention,
  EntityErasure,
  EntityErasurePlan,
  EntityRetentionPut,
  EntityRetentionSetting,
} from '../model/entityRetention';
import type { FirmHandBack } from '../model/handBack';
import type { RecurringGenerateResult } from '../model/recurring';

export interface ListParams {
  q?: string;
  /** A field name, `-` in front for descending; deadlines also sort by `risk` (AF42). */
  sort?: string;
  cursor?: string | null;
  limit?: number;
  status?: string;
  /** A member id, or `me`. */
  assignee?: string;
  client?: string;
  entity?: string;
  /** Powers of attorney and KEP certificates that run out within this many days (or already did). */
  expiringWithin?: number;
  holder?: string;
  /** Files: the tax year and kind of a folder, and the bin instead of the folders. */
  year?: number;
  kind?: string;
  deleted?: boolean;
  /** Files (AF11): the document status, where the file came from, and only those new since my last visit. */
  docStatus?: 'new' | 'processed' | 'archived';
  source?: string;
  new?: boolean;
  /** Time entries and timesheets: the ISO week and the member; invoices: the period (`YYYY-MM`). */
  week?: string;
  member?: string;
  period?: string;
  /** Jobs, tasks and inbox items (AF05): what the system gave to the cover of this away member (account id). */
  coveredFor?: string;
}

/** The filters of a report (`GET /api/firm/v1/reports/{name}`); all optional. */
export interface ReportParams {
  from?: string;
  to?: string;
  client?: string;
  member?: string;
}

/** The CSV layout of a report export (AF36): the field separator and the decimal mark (a comma needs the semicolon). */
export interface ReportExportParams extends ReportParams {
  delimiter?: 'semicolon' | 'comma';
  decimal?: 'point' | 'comma';
}

/** The weekly hours of the firm and its members (`GET /api/firm/v1/capacity/settings`, AF36). */
export interface CapacitySettings {
  defaultWeeklyHours: string;
  firmDefaultSet: boolean;
  members: { memberId: string; weeklyHours: string }[];
}

/** The cover text and the way the signer is reached; both optional. */
export interface SendProposalBody {
  message?: string;
  channel?: 'portal' | 'email';
}

/** What the firm screens need from the BFF firm module (`/api/firm/v1`); tests pass a fake. */
export interface FirmApi {
  me(): Promise<FirmMe>;
  firm(): Promise<FirmSettings>;
  /** The roles screen: every firm role and the permission groups it covers (from the catalogue, any member). */
  roles(): Promise<FirmRoleMatrix>;
  today(): Promise<FirmScreen>;
  /** AF05: what the cover took of my tasks and inbox while I was away (`summary` null: nothing to hand back). */
  handBack(): Promise<FirmHandBack>;
  /** The triage lists; with `client` each is that client group's own (the service filters). */
  triage(client?: string): Promise<FirmScreen>;
  planner(week?: string): Promise<FirmScreen>;
  search(q: string): Promise<FirmSearchResult>;
  clientOverview(id: string): Promise<FirmScreen>;
  /** The onboarding board: leads with their prospects, meetings, AML files, proposals and intake forms (`firm.crm`). */
  onboarding(): Promise<FirmScreen>;
  /** AF50: the at-a-glance rail of a client page, one read. */
  clientRail(id: string): Promise<FirmClientRail>;
  /** AF33: who may file for an entity at an authority (flag `firm.authorities`; 404 when it is off or the client is hidden). */
  filingAuthority(entityId: string, authority: 'nra' | 'nssi'): Promise<FilingAuthority>;
  list(type: RecordType, params?: ListParams): Promise<RecordPage>;
  get(type: RecordType, id: string): Promise<RecordEnvelope>;
  history(type: RecordType, id: string): Promise<HistoryPage>;
  edit(type: RecordType, id: string, patch: Patch, version: number): Promise<RecordEnvelope>;
  transition(
    type: RecordType,
    id: string,
    version: number,
    body: TransitionRequest,
  ): Promise<RecordEnvelope>;
  /** Runs a command of a triage item (`POST /triage-items/{id}/{command}`, `If-Match`): assign, wait, snooze, done, ... */
  triageCommand(
    id: string,
    version: number,
    command: string,
    input: Record<string, unknown>,
  ): Promise<RecordEnvelope>;
  remove(type: RecordType, id: string, version: number): Promise<void>;
  /** Creates a record of the type (one `Idempotency-Key` per call); the answer is the new record. */
  create(type: RecordType, body: Patch): Promise<RecordEnvelope>;
  /** Sends a draft proposal for e-signature (`POST /proposals/{id}/send`); it is locked afterwards. */
  sendProposal(id: string, version: number, body: SendProposalBody): Promise<RecordEnvelope>;
  /** The newest fee-change letter of a proposal, draft or sent (`GET /proposals/{id}/fee-letter`); 404 when it has none. */
  feeLetter(proposalId: string): Promise<FeeLetter>;
  /**
   * Applies a percent (decimal text) to the fees of a draft proposal and drafts the client's letter
   * (`POST /proposals/{id}/fee-change`, `If-Match`). 400 `notice_period` names the line whose start date is too soon.
   */
  changeProposalFees(id: string, version: number, percent: string): Promise<RecordEnvelope>;
  /**
   * Mails the contact of a portal access the invitation, or again (`POST /portal-access/{id}/invite`, `If-Match`).
   * 400 the contact has no address, 503 `identity_unavailable` nothing was sent, 409 the record changed.
   */
  invitePortalAccess(id: string, version: number): Promise<RecordEnvelope>;
  report(name: string, params?: ReportParams): Promise<FirmScreen>;
  /** The report as a CSV (`GET /reports/{name}/export`, AF36): the text with its byte order mark, and the file name. */
  exportReport(
    name: string,
    params?: ReportExportParams,
  ): Promise<{ text: string; fileName: string }>;
  /** The calendar of a range, layers merged (`GET /calendar`, AF16, flag `firm.calendar`: 404 while it is off). */
  calendar(query: CalendarQuery): Promise<CalendarView>;
  calendarMeeting(id: string): Promise<CalendarMeeting>;
  /** Books a meeting (no id) or replaces one (its organiser or a partner); invitations go out by e-mail. */
  saveMeeting(id: string | null, body: MeetingBody): Promise<CalendarMeeting>;
  cancelMeeting(id: string): Promise<CalendarMeeting>;
  /** The caller's own answer to an invitation. */
  answerMeeting(id: string, response: MeetingAnswer): Promise<CalendarMeeting>;
  capacitySettings(): Promise<CapacitySettings>;
  /** The firm's default weekly hours (a number), or one member's own (a number, or null to take them away). */
  setCapacityHours(memberId: string | null, weeklyHours: number | null): Promise<void>;
  /** AF36: the planner's week (flag `firm.reports`; 404 while off) and handing a job or task to another member. */
  plannerWeek(week: string): Promise<PlannerWeek>;
  movePlannerWork(kind: 'job' | 'task', id: string, memberId: string): Promise<PlannerMoveResult>;
  checklist(jobId: string): Promise<Checklist>;
  saveChecklist(jobId: string, items: ChecklistItem[], version: number): Promise<Checklist>;
  comments(record: string): Promise<FirmCommentPage>;
  addComment(record: string, body: string, mentions: string[]): Promise<FirmComment>;
  /** Checks the uploaded bytes of a firm file (`POST /files/{id}/complete`); the file is to sort or received. */
  completeFile(id: string): Promise<RecordEnvelope>;
  /** Sends the bytes to the pre-signed address of a new firm file (never through the BFF). */
  putFileBytes(upload: FileUploadTarget, bytes: Blob): Promise<void>;
  /** Takes a file out of the bin (`POST /files/{id}/restore`, AF11). */
  restoreFile(id: string, version: number): Promise<RecordEnvelope>;
  /** V23: marks a file confidential; it is unshared and no portal contact sees it (`POST /files/{id}/confidential`). */
  markFileConfidential(id: string, version: number): Promise<RecordEnvelope>;
  /** V23: takes the firm's own mark away; the file stays unshared, evidence stays confidential (409 `confidential_evidence`). */
  unmarkFileConfidential(id: string, version: number): Promise<RecordEnvelope>;
  /** V23: attaches a firm file to an AML file as evidence; the BFF marks it confidential first (`POST /aml-files/{id}/documents`). */
  addAmlDocument(amlId: string, version: number, body: AmlDocumentBody): Promise<RecordEnvelope>;
  /** The versions of a file, the current one first (`GET /files/{id}/versions`, AF11). */
  fileVersions(id: string): Promise<FileVersionList>;
  /** Registers the next version of a file; the answer carries the pre-signed `upload` address (AF11). */
  startFileVersion(id: string, body: FileVersionBody): Promise<FileVersionTicket>;
  /** Checks the bytes of the new version; the file then holds them (AF11). */
  completeFileVersion(id: string, number: number): Promise<RecordEnvelope>;
  /** The member's last-visit marker of a client (and entity) is now (`POST /files/visits`, AF11). */
  markFilesVisited(clientId: string, entityId?: string): Promise<{ visitedAt: string }>;
  /** The bytes of a file (or of one of its versions) for the person's device (AF11). */
  downloadFile(id: string, version?: number): Promise<{ blob: Blob; fileName: string }>;
  /** The bank statement of a firm file (`GET /files/{id}/statement`, AF41, flag `firm.bank_import`: 404 while off or for another file). */
  fileStatement(id: string): Promise<FileStatement>;
  /** The statement as CSV for a bookkeeping program (`GET /files/{id}/statement/export`, flag `firm.bookkeeping_bridges`). */
  exportStatement(id: string, delimiter?: CsvDelimiter): Promise<{ blob: Blob; fileName: string }>;
  /** A client's documents index as CSV (`GET /bookkeeping/files-index`, flag `firm.bookkeeping_bridges`). */
  exportFilesIndex(
    clientId: string,
    delimiter?: CsvDelimiter,
  ): Promise<{ blob: Blob; fileName: string }>;
  /** The SAF-T readiness of an entity from facts the member enters (`POST /bookkeeping/saft-readiness`, AF41). */
  saftReadiness(body: SaftReadinessRequest): Promise<SaftReadiness>;
  /** The account mapping of a client (and entity; AF41, flag `firm.journal_import`: 404 while off). `version` 0 while none. */
  accountMapping(clientId: string, entityId?: string): Promise<AccountMapping>;
  /** Replaces the mapping's rows; `version` is the one read (0 or none: a first mapping). 409 `record_changed` when stale. */
  saveAccountMapping(
    clientId: string,
    entityId: string | undefined,
    rows: AccountMappingRow[],
    version: number,
  ): Promise<AccountMapping>;
  /** Sends a journal CSV as it is and stores a preview (`POST /bookkeeping/journal-imports`); nothing is booked yet. */
  previewJournalImport(
    clientId: string,
    entityId: string | undefined,
    file: Blob,
  ): Promise<JournalImport>;
  /** The imports of a client (and entity), newest first. */
  journalImports(clientId: string, entityId?: string, cursor?: string): Promise<JournalImportPage>;
  /** One page of an import's lines in file order. */
  journalLines(importId: string, cursor?: string): Promise<JournalLinePage>;
  /** Books a preview with the mapping; it never changes afterwards. */
  confirmJournalImport(importId: string): Promise<JournalImport>;
  /** Deletes a preview (a confirmed import is 409 `import_confirmed`). */
  discardJournalImport(importId: string): Promise<undefined>;
  /** The client group of the firm's own bank statements (`GET /statement-matching/settings`, AF41d, flag `billing.statement_matching`). */
  statementMatchingSettings(): Promise<StatementMatchingSettings>;
  /** Names that client group, or none (`PUT /statement-matching/settings`, `firm.manage`). */
  setStatementMatchingSettings(ownClientId: string | null): Promise<StatementMatchingSettings>;
  /** The firm's own statements imported in document-service (`GET /statement-imports`). */
  statementImports(): Promise<StatementImportList>;
  /** Asks for the matches of a statement file; later calls answer the stored ones (`POST /statement-imports/{id}/proposals`). */
  proposeStatementMatches(documentId: string): Promise<StatementMatchList>;
  /** The matches of one statement file (`GET /statement-matches?document=`). */
  statementMatches(documentId: string): Promise<StatementMatchList>;
  /** Confirms a match, which records the payment; an ambiguous one names a candidate (`POST /statement-matches/{id}/confirm`). */
  confirmStatementMatch(id: string, invoiceId?: string): Promise<StatementMatch>;
  /** Rejects a proposed match; nothing is recorded (`POST /statement-matches/{id}/reject`). */
  rejectStatementMatch(id: string): Promise<StatementMatch>;
  /** One member's week (`GET /timesheets/{memberId}/{week}`). */
  timesheet(memberId: string, week: string): Promise<RecordEnvelope>;
  timesheetAction(
    memberId: string,
    week: string,
    action: TimesheetAction,
    version: number,
  ): Promise<RecordEnvelope>;
  setAmlAnswers(id: string, version: number, body: AmlAnswers): Promise<RecordEnvelope>;
  /** The earlier review rounds of an AML file, newest first (`GET /aml-files/{id}/rounds`). */
  amlRounds(id: string): Promise<{ items: AmlRound[] }>;
  /** A partner keeps an AML file longer, never shorter (`PUT /aml-files/{id}/retention`). */
  lengthenAmlRetention(
    id: string,
    version: number,
    body: AmlRetentionBody,
  ): Promise<RecordEnvelope>;
  /** A partner holds an AML file: it is not deleted until the hold is lifted (`PUT /aml-files/{id}/hold`). */
  holdAmlFile(id: string, version: number, reason: HoldReason): Promise<RecordEnvelope>;
  liftAmlHold(id: string, version: number): Promise<RecordEnvelope>;
  setAmlCheck(
    id: string,
    key: string,
    version: number,
    body: AmlCheckInput,
  ): Promise<RecordEnvelope>;
  addAmlOwner(id: string, version: number, body: AmlOwnerInput): Promise<RecordEnvelope>;
  recordPayment(id: string, version: number, body: PaymentInput): Promise<RecordEnvelope>;
  remindInvoice(id: string): Promise<void>;
  /** V50: a credit or debit note to an issued document; the answer is the note. */
  addInvoiceNote(
    id: string,
    version: number,
    note: InvoiceNote,
    key: string,
  ): Promise<RecordEnvelope>;
  preferences(): Promise<NotificationPreferences>;
  updatePreferences(body: NotificationPreferencesUpdate): Promise<NotificationPreferences>;
  /** "Urgent only" and mutes of the signed-in member in their firm (AF20). */
  controls(): Promise<NotificationControls>;
  setUrgentOnly(enabled: boolean): Promise<NotificationControls>;
  unmute(kind: 'client' | 'thread', sourceId: string): Promise<void>;
  /** The firm's defaults for the grid; changing them needs firm.manage (403 otherwise). */
  firmDefaults(): Promise<NotificationFirmDefaults>;
  updateFirmDefaults(body: NotificationFirmDefaultsUpdate): Promise<NotificationFirmDefaults>;
  devices(): Promise<NotificationDevices>;
  /** Registers this phone's push token; the answer carries the device id kept for sign-out. */
  registerDevice(body: {
    token: string;
    platform: 'ios' | 'android' | 'web';
  }): Promise<NotificationDevice>;
  removeDevice(id: string): Promise<void>;
  inbox(): Promise<NotificationInbox>;
  markNoticeRead(id: string): Promise<void>;
  /**
   * The firm access log (partners), newest first; `clientId` keeps the records about one client group (AF28), `filters`
   * the member, action, result and time range (AF04), all answered by the service over the whole log.
   */
  accessLog(
    cursor?: string | null,
    clientId?: string,
    filters?: AccessLogFilters,
  ): Promise<AccessLogPage>;
  /** AF28: the exports of a client group, newest first. */
  clientExports(clientId: string): Promise<{ items: ClientExport[] }>;
  /** AF28: collects the client group's data and starts the zip (partners); `handover` is the hand-over package. */
  startClientExport(clientId: string, purpose: 'export' | 'handover'): Promise<ClientExport>;
  /** AF28: a 15-minute download link of a ready export. */
  clientExportLink(exportId: string): Promise<{ url: string; expiresAt: string }>;
  /** The firm's last 20 exports of every client's files, newest first (AF27; 404 while the flag is off, 403 not a partner). */
  /** V48: the firm's deletion requests (partners). 404 while `firm.data_erasure` is off. */
  erasures(): Promise<{ items: Erasure[] }>;
  requestErasure(body: ErasureRequestBody): Promise<Erasure>;
  confirmErasure(id: string): Promise<Erasure>;
  cancelErasure(id: string): Promise<Erasure>;

  firmExports(): Promise<{ items: FirmExport[] }>;
  /** Starts one; 409 `export_running` while another is queued or running. */
  startFirmExport(): Promise<FirmExport>;
  /** A 15-minute download link of a ready one; each link is recorded. */
  firmExportLink(exportId: string): Promise<{ url: string; expiresAt: string }>;
  /** AF28: the offboarding checklist of a client group. */
  offboarding(clientId: string): Promise<ClientOffboarding>;
  /** AF28: the client's entities with their retention settings. */
  clientRetention(clientId: string): Promise<ClientRetention>;
  /** AF28: sets an entity's own retention period and legal hold (`version` for If-Match). */
  setEntityRetention(
    clientId: string,
    entityId: string,
    body: EntityRetentionPut,
    version?: number,
  ): Promise<EntityRetentionSetting>;
  /** AF28: the dry run of an entity's deletion. */
  entityErasurePlan(clientId: string, entityId: string): Promise<EntityErasurePlan>;
  /** AF28: deletes the entity's files whose retention has ended. */
  eraseEntity(clientId: string, entityId: string): Promise<EntityErasure>;
  /** The deadlines of a tax year with the fine of each rule. */
  penalties(year?: number): Promise<PenaltyView>;
  /** AF52: every record kind with its statuses, and the firm's automation rules (Firm → Workflows). */
  workflows(): Promise<WorkflowsView>;
  /** AF08: makes the jobs of recurring work due within each job template's lead days (`asOf` default today). */
  generateRecurring(asOf?: string): Promise<RecurringGenerateResult>;
  /** Where the server-sent event stream is (`GET /api/firm/v1/events`). */
  eventsUrl(): string;
}

/** One version of a firm file (AF11). */
export interface FileVersion {
  number: number;
  current: boolean;
  name: string;
  contentType: string;
  size: number;
  uploadedBy?: string;
  createdAt?: string;
}
export interface FileVersionList {
  items: FileVersion[];
}
export interface FileVersionBody {
  name?: string;
  contentType: string;
  size: number;
}
export interface FileVersionTicket {
  fileId: string;
  number: number;
  upload: FileUploadTarget;
}

/** Where and how to PUT the bytes of a new firm file (the `upload` of its creation answer). */
export interface FileUploadTarget {
  uploadUrl: string;
  method?: string;
  headers?: Record<string, string>;
}

export type CsvDelimiter = 'comma' | 'semicolon';

export type TimesheetAction = 'submit' | 'approve' | 'sendback';

const BASE = '/api/firm/v1';
const MERGE_PATCH = 'application/merge-patch+json';

const seg = encodeURIComponent;

/** The `client` and optional `entity` query of the journal routes. */
function scopeOf(clientId: string, entityId: string | undefined): string {
  const query = new URLSearchParams({ client: clientId });
  if (entityId) query.set('entity', entityId);
  return query.toString();
}

function queryOf(params: ListParams): string {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.sort) query.set('sort', params.sort);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.status) query.set('status', params.status);
  if (params.assignee) query.set('assignee', params.assignee);
  if (params.client) query.set('client', params.client);
  if (params.entity) query.set('entity', params.entity);
  if (params.holder) query.set('holder', params.holder);
  if (params.expiringWithin !== undefined) {
    query.set('expiringWithin', String(params.expiringWithin));
  }
  if (params.year !== undefined) query.set('year', String(params.year));
  if (params.kind) query.set('kind', params.kind);
  if (params.deleted) query.set('deleted', 'true');
  if (params.week) query.set('week', params.week);
  if (params.member) query.set('member', params.member);
  if (params.period) query.set('period', params.period);
  if (params.docStatus) query.set('docStatus', params.docStatus);
  if (params.source) query.set('source', params.source);
  if (params.new) query.set('new', 'true');
  if (params.coveredFor) query.set('coveredFor', params.coveredFor);
  if (params.limit) query.set('limit', String(params.limit));
  const text = query.toString();
  return text ? `?${text}` : '';
}

function reportQuery(params: ReportExportParams): string {
  const query = new URLSearchParams();
  for (const key of ['from', 'to', 'client', 'member', 'delimiter', 'decimal'] as const) {
    const value = params[key];
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** The firm API over the shared request layer (retries, CSRF, connection banner); labels come back in `language()`. */
export class HttpFirmApi implements FirmApi {
  constructor(
    private readonly api: Api,
    private readonly language: () => string,
  ) {}

  private read<T>(path: string): Promise<T> {
    return this.api.request<T>('GET', `${BASE}${path}`, undefined, { language: this.language() });
  }

  me() {
    return this.read<FirmMe>('/me');
  }

  firm() {
    return this.read<FirmSettings>('/firm');
  }

  roles() {
    return this.read<FirmRoleMatrix>('/roles');
  }

  today() {
    return this.read<FirmScreen>('/today');
  }

  handBack() {
    return this.read<FirmHandBack>('/hand-back');
  }

  triage(client?: string) {
    const query = client ? `?client=${seg(client)}` : '';
    return this.read<FirmScreen>(`/triage${query}`);
  }

  planner(week?: string) {
    return this.read<FirmScreen>(`/planner${week ? `?week=${seg(week)}` : ''}`);
  }

  search(q: string) {
    return this.read<FirmSearchResult>(`/search?q=${seg(q)}`);
  }

  clientOverview(id: string) {
    return this.read<FirmScreen>(`/clients/${seg(id)}/overview`);
  }

  onboarding() {
    return this.read<FirmScreen>('/onboarding');
  }

  clientRail(id: string) {
    return this.read<FirmClientRail>(`/clients/${seg(id)}/rail`);
  }

  filingAuthority(entityId: string, authority: 'nra' | 'nssi') {
    return this.read<FilingAuthority>(
      `/entities/${seg(entityId)}/filing-authority?authority=${authority}`,
    );
  }

  list(type: RecordType, params: ListParams = {}) {
    return this.read<RecordPage>(`/${type}${queryOf(params)}`);
  }

  get(type: RecordType, id: string) {
    return this.read<RecordEnvelope>(`/${type}/${seg(id)}`);
  }

  history(type: RecordType, id: string) {
    return this.read<HistoryPage>(`/${type}/${seg(id)}/history`);
  }

  edit(type: RecordType, id: string, patch: Patch, version: number) {
    return this.api.request<RecordEnvelope>('PATCH', `${BASE}/${type}/${seg(id)}`, patch, {
      ifMatch: `"${version}"`,
      contentType: MERGE_PATCH,
      language: this.language(),
    });
  }

  remove(type: RecordType, id: string, version: number) {
    return this.api.request<void>('DELETE', `${BASE}/${type}/${seg(id)}`, undefined, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  create(type: RecordType, body: Patch) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/${type}`, body, {
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  sendProposal(id: string, version: number, body: SendProposalBody) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/proposals/${seg(id)}/send`, body, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  feeLetter(proposalId: string) {
    return this.api.request<FeeLetter>(
      'GET',
      `${BASE}/proposals/${seg(proposalId)}/fee-letter`,
      undefined,
      {
        language: this.language(),
        retries: 0,
      },
    );
  }

  changeProposalFees(id: string, version: number, percent: string) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/proposals/${seg(id)}/fee-change`,
      { percent },
      { ifMatch: `"${String(version)}"`, language: this.language() },
    );
  }

  invitePortalAccess(id: string, version: number) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/portal-access/${seg(id)}/invite`,
      undefined,
      {
        ifMatch: `"${version}"`,
        language: this.language(),
      },
    );
  }

  report(name: string, params: ReportParams = {}) {
    return this.read<FirmScreen>(`/reports/${seg(name)}${reportQuery(params)}`);
  }

  exportReport(name: string, params: ReportExportParams = {}) {
    return this.api.downloadFile(
      `${BASE}/reports/${seg(name)}/export${reportQuery(params)}`,
      `report-${name}.csv`,
    );
  }

  calendar(query: CalendarQuery) {
    const params = new URLSearchParams({
      from: query.from,
      to: query.to,
      scope: query.scope,
      layers: query.layers.join(','),
    });
    return this.read<CalendarView>(`/calendar?${params}`);
  }

  calendarMeeting(id: string) {
    return this.read<CalendarMeeting>(`/calendar/meetings/${seg(id)}`);
  }

  saveMeeting(id: string | null, body: MeetingBody) {
    return id
      ? this.api.request<CalendarMeeting>('PUT', `${BASE}/calendar/meetings/${seg(id)}`, body)
      : this.api.request<CalendarMeeting>('POST', `${BASE}/calendar/meetings`, body);
  }

  cancelMeeting(id: string) {
    return this.api.request<CalendarMeeting>(
      'POST',
      `${BASE}/calendar/meetings/${seg(id)}/cancel`,
      {},
    );
  }

  answerMeeting(id: string, response: MeetingAnswer) {
    return this.api.request<CalendarMeeting>(
      'POST',
      `${BASE}/calendar/meetings/${seg(id)}/response`,
      { response },
    );
  }

  capacitySettings() {
    return this.read<CapacitySettings>('/capacity/settings');
  }

  async setCapacityHours(memberId: string | null, weeklyHours: number | null) {
    const path = memberId ? `/members/${seg(memberId)}` : '/default';
    await this.api.request<void>('PUT', `${BASE}/capacity/settings${path}`, { weeklyHours });
  }

  plannerWeek(week: string) {
    return this.read<PlannerWeek>(`/planner/week?week=${encodeURIComponent(week)}`);
  }

  movePlannerWork(kind: 'job' | 'task', id: string, memberId: string) {
    return this.api.request<PlannerMoveResult>('POST', `${BASE}/planner/moves`, {
      kind,
      id,
      memberId,
    });
  }

  checklist(jobId: string) {
    return this.read<Checklist>(`/jobs/${seg(jobId)}/checklist`);
  }

  saveChecklist(jobId: string, items: ChecklistItem[], version: number) {
    return this.api.request<Checklist>(
      'PUT',
      `${BASE}/jobs/${seg(jobId)}/checklist`,
      { items: items.map(({ text, done }) => ({ text, done })) },
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }

  comments(record: string) {
    return this.read<FirmCommentPage>(`/comments?record=${seg(record)}&limit=100`);
  }

  addComment(record: string, body: string, mentions: string[]) {
    return this.api.request<FirmComment>(
      'POST',
      `${BASE}/comments`,
      { record, body, ...(mentions.length > 0 ? { mentions } : {}) },
      { idempotencyKey: newIdempotencyKey(), language: this.language() },
    );
  }

  eventsUrl() {
    return this.api.urlFor(`${BASE}/events`);
  }

  completeFile(id: string) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/files/${seg(id)}/complete`,
      undefined,
      {
        language: this.language(),
      },
    );
  }

  async putFileBytes(upload: FileUploadTarget, bytes: Blob) {
    const res = await fetch(upload.uploadUrl, {
      method: upload.method ?? 'PUT',
      headers: upload.headers ?? {},
      body: bytes,
    });
    if (!res.ok) throw new Error('upload_failed');
  }

  restoreFile(id: string, version: number) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/files/${seg(id)}/restore`, undefined, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  markFileConfidential(id: string, version: number) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/files/${seg(id)}/confidential`,
      { reason: 'firm' },
      { ifMatch: `"${String(version)}"`, language: this.language() },
    );
  }

  unmarkFileConfidential(id: string, version: number) {
    return this.api.request<RecordEnvelope>(
      'DELETE',
      `${BASE}/files/${seg(id)}/confidential`,
      undefined,
      { ifMatch: `"${String(version)}"`, language: this.language() },
    );
  }

  addAmlDocument(amlId: string, version: number, body: AmlDocumentBody) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/aml-files/${seg(amlId)}/documents`,
      body,
      {
        ifMatch: `"${String(version)}"`,
        idempotencyKey: newIdempotencyKey(),
        language: this.language(),
      },
    );
  }

  fileVersions(id: string) {
    return this.read<FileVersionList>(`/files/${seg(id)}/versions`);
  }

  startFileVersion(id: string, body: FileVersionBody) {
    return this.api.request<FileVersionTicket>('POST', `${BASE}/files/${seg(id)}/versions`, body, {
      language: this.language(),
    });
  }

  completeFileVersion(id: string, number: number) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/files/${seg(id)}/versions/${number}/complete`,
      undefined,
      { language: this.language() },
    );
  }

  markFilesVisited(clientId: string, entityId?: string) {
    return this.api.request<{ visitedAt: string }>(
      'POST',
      `${BASE}/files/visits`,
      { clientId, ...(entityId ? { entityId } : {}) },
      { language: this.language() },
    );
  }

  downloadFile(id: string, version?: number) {
    const path =
      version === undefined
        ? `${BASE}/files/${seg(id)}/content`
        : `${BASE}/files/${seg(id)}/versions/${version}/content`;
    return this.api.downloadBlob(path, 'document');
  }

  fileStatement(id: string) {
    return this.read<FileStatement>(`/files/${seg(id)}/statement`);
  }

  exportStatement(id: string, delimiter?: CsvDelimiter) {
    const query = delimiter ? `?delimiter=${delimiter}` : '';
    return this.api.downloadBlob(
      `${BASE}/files/${seg(id)}/statement/export${query}`,
      'statement.csv',
      {
        language: this.language(),
      },
    );
  }

  exportFilesIndex(clientId: string, delimiter?: CsvDelimiter) {
    const query = new URLSearchParams({ client: clientId });
    if (delimiter) query.set('delimiter', delimiter);
    return this.api.downloadBlob(`${BASE}/bookkeeping/files-index?${query}`, 'files-index.csv', {
      language: this.language(),
    });
  }

  saftReadiness(body: SaftReadinessRequest) {
    return this.api.request<SaftReadiness>('POST', `${BASE}/bookkeeping/saft-readiness`, body, {
      language: this.language(),
    });
  }

  accountMapping(clientId: string, entityId?: string) {
    return this.read<AccountMapping>(`/bookkeeping/account-mapping?${scopeOf(clientId, entityId)}`);
  }

  saveAccountMapping(
    clientId: string,
    entityId: string | undefined,
    rows: AccountMappingRow[],
    version: number,
  ) {
    return this.api.request<AccountMapping>(
      'PUT',
      `${BASE}/bookkeeping/account-mapping?${scopeOf(clientId, entityId)}`,
      { rows },
      { language: this.language(), ...(version > 0 ? { ifMatch: `"${String(version)}"` } : {}) },
    );
  }

  previewJournalImport(clientId: string, entityId: string | undefined, file: Blob) {
    return this.api.request<JournalImport>(
      'POST',
      `${BASE}/bookkeeping/journal-imports?${scopeOf(clientId, entityId)}`,
      file,
      {
        language: this.language(),
        contentType: 'text/csv',
        raw: true,
        retries: 0,
        timeoutMs: 40_000,
      },
    );
  }

  journalImports(clientId: string, entityId?: string, cursor?: string) {
    const query = new URLSearchParams(scopeOf(clientId, entityId));
    if (cursor) query.set('cursor', cursor);
    return this.read<JournalImportPage>(`/bookkeeping/journal-imports?${query}`);
  }

  journalLines(importId: string, cursor?: string) {
    const query = cursor ? `?cursor=${seg(cursor)}` : '';
    return this.read<JournalLinePage>(
      `/bookkeeping/journal-imports/${seg(importId)}/lines${query}`,
    );
  }

  confirmJournalImport(importId: string) {
    return this.api.request<JournalImport>(
      'POST',
      `${BASE}/bookkeeping/journal-imports/${seg(importId)}/confirm`,
      undefined,
      { language: this.language(), retries: 0 },
    );
  }

  discardJournalImport(importId: string) {
    return this.api.request<undefined>(
      'DELETE',
      `${BASE}/bookkeeping/journal-imports/${seg(importId)}`,
      undefined,
      { language: this.language() },
    );
  }

  statementMatchingSettings() {
    return this.read<StatementMatchingSettings>('/statement-matching/settings');
  }

  setStatementMatchingSettings(ownClientId: string | null) {
    return this.api.request<StatementMatchingSettings>(
      'PUT',
      `${BASE}/statement-matching/settings`,
      { ownClientId },
      { language: this.language() },
    );
  }

  statementImports() {
    return this.read<StatementImportList>('/statement-imports');
  }

  proposeStatementMatches(documentId: string) {
    return this.api.request<StatementMatchList>(
      'POST',
      `${BASE}/statement-imports/${seg(documentId)}/proposals`,
      undefined,
      { language: this.language() },
    );
  }

  statementMatches(documentId: string) {
    return this.read<StatementMatchList>(`/statement-matches?document=${seg(documentId)}`);
  }

  confirmStatementMatch(id: string, invoiceId?: string) {
    return this.api.request<StatementMatch>(
      'POST',
      `${BASE}/statement-matches/${seg(id)}/confirm`,
      invoiceId ? { invoiceId } : undefined,
      { language: this.language() },
    );
  }

  rejectStatementMatch(id: string) {
    return this.api.request<StatementMatch>(
      'POST',
      `${BASE}/statement-matches/${seg(id)}/reject`,
      undefined,
      { language: this.language() },
    );
  }

  timesheet(memberId: string, week: string) {
    return this.read<RecordEnvelope>(`/timesheets/${seg(memberId)}/${seg(week)}`);
  }

  timesheetAction(memberId: string, week: string, action: TimesheetAction, version: number) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/timesheets/${seg(memberId)}/${seg(week)}/${action}`,
      undefined,
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }

  setAmlAnswers(id: string, version: number, body: AmlAnswers) {
    return this.api.request<RecordEnvelope>('PUT', `${BASE}/aml-files/${seg(id)}/answers`, body, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  amlRounds(id: string) {
    return this.read<{ items: AmlRound[] }>(`/aml-files/${seg(id)}/rounds`);
  }

  lengthenAmlRetention(id: string, version: number, body: AmlRetentionBody) {
    return this.api.request<RecordEnvelope>('PUT', `${BASE}/aml-files/${seg(id)}/retention`, body, {
      ifMatch: `"${String(version)}"`,
      language: this.language(),
    });
  }

  holdAmlFile(id: string, version: number, reason: HoldReason) {
    return this.api.request<RecordEnvelope>(
      'PUT',
      `${BASE}/aml-files/${seg(id)}/hold`,
      { reason },
      { ifMatch: `"${String(version)}"`, language: this.language() },
    );
  }

  liftAmlHold(id: string, version: number) {
    return this.api.request<RecordEnvelope>(
      'DELETE',
      `${BASE}/aml-files/${seg(id)}/hold`,
      undefined,
      { ifMatch: `"${String(version)}"`, language: this.language() },
    );
  }

  setAmlCheck(id: string, key: string, version: number, body: AmlCheckInput) {
    return this.api.request<RecordEnvelope>(
      'PUT',
      `${BASE}/aml-files/${seg(id)}/checks/${seg(key)}`,
      body,
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }

  addAmlOwner(id: string, version: number, body: AmlOwnerInput) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/aml-files/${seg(id)}/owners`, body, {
      ifMatch: `"${version}"`,
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  recordPayment(id: string, version: number, body: PaymentInput) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/invoices/${seg(id)}/payments`, body, {
      ifMatch: `"${version}"`,
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  addInvoiceNote(id: string, version: number, note: InvoiceNote, key: string) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/invoices/${seg(id)}/${note.kind}-notes`,
      note.body,
      { ifMatch: `"${String(version)}"`, idempotencyKey: key, language: this.language() },
    );
  }

  remindInvoice(id: string) {
    return this.api.request<void>('POST', `${BASE}/invoices/${seg(id)}/remind`, undefined, {
      language: this.language(),
    });
  }

  preferences() {
    return this.read<NotificationPreferences>('/notifications/preferences');
  }

  updatePreferences(body: NotificationPreferencesUpdate) {
    return this.api.request<NotificationPreferences>(
      'PUT',
      `${BASE}/notifications/preferences`,
      body,
      { language: this.language() },
    );
  }

  controls() {
    return this.read<NotificationControls>('/notifications/controls');
  }

  setUrgentOnly(enabled: boolean) {
    return this.api.request<NotificationControls>(
      'PUT',
      `${BASE}/notifications/controls/urgent-only`,
      { enabled },
      { language: this.language() },
    );
  }

  unmute(kind: 'client' | 'thread', sourceId: string) {
    return this.api.request<void>(
      'DELETE',
      `${BASE}/notifications/controls/mutes/${kind}/${seg(sourceId)}`,
      undefined,
      { language: this.language() },
    );
  }

  firmDefaults() {
    return this.read<NotificationFirmDefaults>('/notifications/firm-defaults');
  }

  updateFirmDefaults(body: NotificationFirmDefaultsUpdate) {
    return this.api.request<NotificationFirmDefaults>(
      'PUT',
      `${BASE}/notifications/firm-defaults`,
      body,
      { language: this.language() },
    );
  }

  devices() {
    return this.read<NotificationDevices>('/notifications/devices');
  }

  registerDevice(body: { token: string; platform: 'ios' | 'android' | 'web' }) {
    return this.api.request<NotificationDevice>('POST', `${BASE}/notifications/devices`, body, {
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  removeDevice(id: string) {
    return this.api.request<void>('DELETE', `${BASE}/notifications/devices/${seg(id)}`, undefined, {
      language: this.language(),
    });
  }

  inbox() {
    return this.read<NotificationInbox>('/notifications/inbox?limit=50');
  }

  markNoticeRead(id: string) {
    return this.api.request<void>(
      'POST',
      `${BASE}/notifications/inbox/${seg(id)}/read`,
      undefined,
      { language: this.language() },
    );
  }

  accessLog(cursor?: string | null, clientId?: string, filters?: AccessLogFilters) {
    const client = clientId ? `&clientId=${seg(clientId)}` : '';
    const narrowed = Object.entries(filters ?? {})
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
      .map(([key, value]) => `&${key}=${seg(value)}`)
      .join('');
    return this.read<AccessLogPage>(
      `/access-log?limit=50${client}${narrowed}${cursor ? `&cursor=${seg(cursor)}` : ''}`,
    );
  }

  clientExports(clientId: string) {
    return this.read<{ items: ClientExport[] }>(`/clients/${seg(clientId)}/exports`);
  }

  startClientExport(clientId: string, purpose: 'export' | 'handover') {
    return this.api.request<ClientExport>('POST', `${BASE}/clients/${seg(clientId)}/exports`, {
      purpose,
    });
  }

  clientExportLink(exportId: string) {
    return this.api.request<{ url: string; expiresAt: string }>(
      'POST',
      `${BASE}/client-exports/${seg(exportId)}/link`,
    );
  }

  erasures() {
    return this.read<{ items: Erasure[] }>('/erasure-requests');
  }

  requestErasure(body: ErasureRequestBody) {
    return this.api.request<Erasure>('POST', `${BASE}/erasure-requests`, body);
  }

  confirmErasure(id: string) {
    return this.api.request<Erasure>('POST', `${BASE}/erasure-requests/${seg(id)}/confirmation`);
  }

  cancelErasure(id: string) {
    return this.api.request<Erasure>('POST', `${BASE}/erasure-requests/${seg(id)}/cancellation`);
  }

  firmExports() {
    return this.read<{ items: FirmExport[] }>('/firm-exports');
  }

  startFirmExport() {
    return this.api.request<FirmExport>('POST', `${BASE}/firm-exports`);
  }

  firmExportLink(exportId: string) {
    return this.api.request<{ url: string; expiresAt: string }>(
      'POST',
      `${BASE}/firm-exports/${seg(exportId)}/link`,
    );
  }

  offboarding(clientId: string) {
    return this.read<ClientOffboarding>(`/clients/${seg(clientId)}/offboarding`);
  }

  clientRetention(clientId: string) {
    return this.read<ClientRetention>(`/clients/${seg(clientId)}/retention`);
  }

  setEntityRetention(
    clientId: string,
    entityId: string,
    body: EntityRetentionPut,
    version?: number,
  ) {
    return this.api.request<EntityRetentionSetting>(
      'PUT',
      `${BASE}/clients/${seg(clientId)}/entities/${seg(entityId)}/retention`,
      body,
      version === undefined ? {} : { ifMatch: `"${version}"` },
    );
  }

  entityErasurePlan(clientId: string, entityId: string) {
    return this.api.request<EntityErasurePlan>(
      'POST',
      `${BASE}/clients/${seg(clientId)}/entities/${seg(entityId)}/erasures`,
      { dryRun: true },
    );
  }

  eraseEntity(clientId: string, entityId: string) {
    return this.api.request<EntityErasure>(
      'POST',
      `${BASE}/clients/${seg(clientId)}/entities/${seg(entityId)}/erasures`,
      { dryRun: false },
      { retries: 0 },
    );
  }

  penalties(year?: number) {
    return this.read<PenaltyView>(`/penalties${year ? `?year=${year}` : ''}`);
  }

  workflows() {
    return this.read<WorkflowsView>('/workflows');
  }

  generateRecurring(asOf?: string) {
    return this.api.request<RecurringGenerateResult>(
      'POST',
      `${BASE}/job-templates/generate${asOf ? `?asOf=${seg(asOf)}` : ''}`,
      undefined,
      { language: this.language() },
    );
  }

  triageCommand(id: string, version: number, command: string, input: Record<string, unknown>) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/triage-items/${seg(id)}/${seg(command)}`,
      input,
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }

  transition(type: RecordType, id: string, version: number, body: TransitionRequest) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/${type}/${seg(id)}/transitions`,
      body,
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }
}

/** Turns a call into the panel's `Outcome`: the problem of a refused call, never a thrown error. */
export async function outcomeOf(call: () => Promise<unknown>): Promise<Outcome> {
  try {
    await call();
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, problem: { status: e.status, code: e.code } };
    throw e;
  }
}
