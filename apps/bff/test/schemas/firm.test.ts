// What the request schemas of the firm workspace (records, screens, billing, notifications) accept, reject and change.
import { describe } from 'vitest';
import * as firm from '../../src/schemas/firm.js';
import { pinSchemas } from './pin.js';
import { DAY, ID, ID2, INSTANT } from './samples.js';

const RECORD = `work:job:${ID}`;
const SWITCH = { eventKey: 'job.due', channel: 'email', enabled: true };
const PARTY = { name: 'Synthetic Ltd', address: 'x', vatNumber: 'BG000000000', individual: false };

describe('records and files', () => {
  pinSchemas(firm, {
    RecordIdParams: { id: ID },
    FilingAuthorityQuery: { authority: 'nssi' },
    SortBody: { kind: 'other', docType: 'invoice', learn: { text: 'invoice', weight: 1.5 } },
    ShowQuery: { show: 'special' },
    SortQueueQuery: { client: ID, year: '2025', limit: '10', cursor: 'c' },
    ListQuery: {
      q: 'x',
      sort: '-name',
      limit: '10',
      cursor: 'c',
      status: 'open,done',
      assignee: 'me',
      client: ID,
      expiringWithin: '30',
      year: '2025',
      kind: 'contracts',
      deleted: 'true',
      week: '2026-W09',
      period: '2026-02',
      docStatus: 'new',
      source: 'upload',
    },
    FileVersionBody: { name: 'a.pdf', contentType: 'application/pdf', size: 10 },
    FileVisitBody: { clientId: ID, entityId: ID2 },
    FileVersionParams: { id: ID, number: '2' },
    HistoryQuery: { cursor: 'c', limit: '10' },
    RecordBody: { name: 'x', nested: { a: [1, null] } },
    TransitionBody: { to: 'done', input: { note: 'x' } },
    SendProposalBody: { message: 'x', channel: 'email' },
    BulkBody: { ids: [ID], action: 'done', input: { note: 'x' } },
    IfMatch: '"7"',
    IdempotencyKey: ID,
    FilesIndexQuery: { client: ID, entity: ID2, year: '2025', delimiter: 'comma' },
    ConfidentialBody: { reason: 'firm' },
  });
});

describe('screens, triage and comments', () => {
  pinSchemas(firm, {
    TriageQuery: { client: ID },
    PlannerQuery: { week: '2026-W09' },
    SearchQuery: { q: 'ab' },
    ReportParams: { name: 'work-in-progress' },
    ReportQuery: { from: DAY, to: DAY, client: ID, member: ID2 },
    ReportExportQuery: { from: DAY, client: ID, delimiter: 'comma', decimal: 'point' },
    ChecklistBody: { items: [{ text: 'x', done: true }] },
    RecordRef: RECORD,
    CommentsQuery: { record: RECORD, cursor: 'c', limit: '10' },
    TriageCommandParams: { id: ID, command: 'assign' },
    TriageCommandBody: { to: ID },
    ThreadCommandParams: { id: ID, command: 'read' },
    InboxSettingsBody: { firstReplyHours: 24 },
    CommentBody: { record: RECORD, body: 'x', mentions: [ID] },
    TimesheetParams: { memberId: ID, week: '2026-W09' },
    TimesheetActionParams: { memberId: ID, week: '2026-W09', action: 'submit' },
    PenaltyQuery: { year: '2025', country: 'bg' },
  });
});

describe('AML files', () => {
  pinSchemas(firm, {
    AmlAnswersBody: { country: 'BG', cash: 'yes', pep: 'no', owners: 'simple' },
    AmlCheckParams: { id: ID, key: 'pep' },
    AmlCheckBody: { done: true, evidenceDate: DAY, note: 'x' },
    AmlOwnerBody: {
      name: 'Synthetic',
      identifier: 'x1',
      birthDate: '1990-01-02',
      country: 'BG',
      sharePercent: '50.00',
      control: 'shares',
    },
    AmlDocumentBody: { documentId: ID, kind: 'id_card', expiresOn: DAY },
    AmlDocumentParams: { id: ID, documentId: ID2 },
    AmlRetentionBody: { reason: 'longer_term', keepUntil: DAY, countFrom: DAY },
    AmlHoldBody: { reason: 'legal_claim' },
  });
});

describe('billing', () => {
  pinSchemas(firm, {
    PaymentBody: { amount: '10.00', paidOn: DAY, method: 'cash', reference: 'x' },
    CreditNoteBody: {
      reason: 'x',
      amount: { amount: '10.00', currency: 'EUR' },
      lines: [{ lineId: ID, net: '1.00' }],
      taxEventDate: DAY,
      recipient: PARTY,
    },
    DebitNoteBody: {
      reason: 'x',
      lines: [
        { description: 'x', quantity: '1.5', unitPrice: '2', vatRate: '20', noVatReason: 'x' },
      ],
      dueDate: DAY,
      recipient: PARTY,
    },
    BillingSettingsBody: {
      paymentTermDays: 14,
      pauseOnOverdue: true,
      overdueDays: 30,
      firstInvoiceNumber: 1,
      debitNoticeDays: 5,
      issuer: PARTY,
      vatRegistered: true,
    },
    StatementMatchingSettingsBody: { ownClientId: ID },
    StatementMatchesQuery: { document: ID, status: 'proposed' },
    StatementImportsQuery: { status: 'pending' },
    StatementMatchConfirmBody: { invoiceId: ID },
  });
});

describe('notifications and the access log', () => {
  pinSchemas(firm, {
    PreferencesBody: {
      locale: 'bg',
      quietHours: { enabled: true, start: '22:00', end: '07:00' },
      digest: { enabled: true, hour: 8 },
      settings: [SWITCH],
    },
    FirmDefaultsBody: { settings: [{ ...SWITCH, reset: true }] },
    UrgentOnlyBody: { enabled: true },
    MuteBody: { kind: 'client', sourceId: ID, until: INSTANT },
    MuteParams: { kind: 'thread', sourceId: ID },
    DeviceBody: { token: 't', platform: 'web' },
    InboxQuery: { limit: '10' },
    AccessLogQuery: {
      limit: '10',
      cursor: 'c',
      clientId: ID,
      actorId: 'a',
      permission: 'p',
      result: 'deny',
      from: INSTANT,
      to: INSTANT,
    },
  });
});

describe('exports and journals', () => {
  pinSchemas(firm, {
    StatementExportQuery: { delimiter: 'semicolon' },
    SaftReadinessBody: {
      clientId: ID,
      entityId: ID2,
      sizeClass: 'small',
      vatRegistered: true,
      netSalesRevenue: '1000.00',
      currency: 'EUR',
      asOf: DAY,
    },
    JournalScopeQuery: { client: ID, entity: ID2 },
    JournalListQuery: { client: ID, entity: ID2, cursor: 'c', limit: '10' },
    JournalLinesQuery: { cursor: 'c', limit: '10' },
    JournalImportParams: { importId: ID },
    AccountMappingBody: { rows: [{ sourceAccount: '411', targetAccount: '4110', label: 'x' }] },
  });
});
