// What the request schemas of the firm's accounting, books, payroll, catalogue, templates and mail accept and change.
import { describe } from 'vitest';
import * as accounting from '../../src/schemas/firmAccounting.js';
import * as books from '../../src/schemas/firmBooks.js';
import * as catalogue from '../../src/schemas/firmCatalogue.js';
import * as consumer from '../../src/schemas/firmConsumer.js';
import * as erasure from '../../src/schemas/firmErasure.js';
import * as mail from '../../src/schemas/firmMail.js';
import * as payroll from '../../src/schemas/firmPayroll.js';
import * as templates from '../../src/schemas/firmTemplates.js';
import { pinSchemas } from './pin.js';
import { DAY, ID, ID2, MAIL } from './samples.js';

const OWNER = { client: ID, entity: ID2 };
const PAGE = { limit: '10', cursor: 'c' };
const CONTENT = {
  subject: 'x',
  body: 'x',
  dueInDays: 5,
  items: [{ text: 'x', dueInDays: 1, priority: 'normal' }],
};

describe('accounting and VAT', () => {
  pinSchemas(accounting, {
    ProfileListQuery: { ...OWNER, ...PAGE, status: 'active' },
    OnDayQuery: { date: DAY },
    AccountingSettingsBody: { version: 0, requireApproval: true },
    VatPeriodListQuery: { ...OWNER, ...PAGE, status: 'open' },
    VatEntryListQuery: { ...PAGE, period: ID, ledger: 'sales', q: 'x', duplicates: 'true' },
    VatBulkBody: { action: 'exclude', ids: [ID] },
    VatFilesBody: { files: [{ name: 'a.txt', contentBase64: 'YQ==' }] },
    VatSnapshotFileParams: { id: ID, revision: '1', name: 'a.txt' },
    CorporateSnapshotParams: { id: ID, revision: '1' },
    TaxYearQuery: { year: '2025' },
    VatMonthsQuery: { entity: ID, limit: '6', cursor: 'c' },
    VatFirmMonthParams: { period: '2026-02' },
  });
});

describe('books', () => {
  pinSchemas(books, {
    BookAccountListQuery: { ...OWNER, ...PAGE, status: 'active', type: 'asset', role: 'cash' },
    BookEntryListQuery: { ...PAGE, status: 'draft', source: 'bank', account: ID, from: DAY },
    BankMovementListQuery: { ...PAGE, status: 'open', account: ID, statement: ID2, to: DAY },
    BookAssetListQuery: { ...PAGE, status: 'active' },
    BookPeriodListQuery: { ...PAGE, status: 'open' },
    BookCompanyQuery: { entityId: ID },
    BookChartQuery: { entity: ID },
    BookSpanQuery: { entityId: ID, from: '2026-01', to: '2026-02' },
    BookLedgerQuery: { ...PAGE, accountId: ID, from: '2026-01' },
    BookOpenItemsQuery: { entityId: ID, asOf: DAY },
    BookYearQuery: { entityId: ID, year: '2025' },
    BookCategoriesQuery: { year: '2025' },
    BookRuleParams: { rule: 'bank_fee' },
    BookCompanyMonthParams: { entityId: ID, period: '2026-02' },
    BookFirmMonthParams: { period: '2026-02' },
    BookStatementBody: { entityId: ID, accountId: ID2, fileId: ID, iban: `BG00${'0'.repeat(18)}` },
  });
});

describe('payroll', () => {
  pinSchemas(payroll, {
    PersonListQuery: { ...OWNER, ...PAGE, status: 'active' },
    ContractListQuery: { ...PAGE, person: ID, month: '2026-02', status: 'recorded' },
    AbsenceListQuery: { ...PAGE, contract: ID },
    RunListQuery: { ...PAGE, status: 'open' },
    PayrollInputParams: { id: ID, contractId: ID2 },
    PayslipParams: { id: ID, ref: ID2 },
    RevisionQuery: { revision: '1' },
    PayrollLayoutQuery: { year: '2025' },
    PayrollMonthsQuery: { entity: ID, limit: '6', cursor: 'c' },
    PayrollPeriodParams: { period: '2026-02' },
  });
});

describe('catalogue and templates', () => {
  pinSchemas(catalogue, {
    CatalogueQuery: { group: 'vat', q: 'x' },
    CatalogueKeyParams: { key: 'vat_month' },
    CatalogueDetailQuery: { country: 'bg' },
    AddServicesBody: { keys: ['vat_month'], language: 'en' },
    StartWorkBody: {
      clientId: ID,
      entityId: ID2,
      date: DAY,
      engagementId: ID,
      sendRequest: true,
    },
    JobDocumentRequestBody: { due: DAY },
    GenerateDeadlinesQuery: { year: '2026', country: 'BG' },
    DeadlineDecisionBody: { entityId: ID, ruleKey: 'vat-month', year: 2026, notApplicable: true },
    FollowUpsBody: { keys: ['vat_month'] },
  });
  pinSchemas(templates, {
    TemplateKind: 'message',
    TemplateContent: CONTENT,
    TemplateListQuery: { kind: 'message', status: 'active', q: 'x' },
    TemplateUsesQuery: { target: ID },
    TemplateBody: { kind: 'message', name: 'x', content: {} },
    TemplateEditBody: { name: 'x', content: {} },
    TemplatePreviewBody: { kind: 'message', content: {}, context: { client: 'x' } },
    TemplateUseBody: { version: 1, context: { client: 'x' } },
    TemplateIdParams: { id: ID },
    TemplateVersionParams: { id: ID, version: '1' },
    JobTemplateParams: { jobId: ID, templateId: ID2 },
    DraftMailBody: { version: 1, to: [MAIL], cc: [MAIL], mailboxId: ID },
  });
});

describe('mail, legal details and deletion', () => {
  pinSchemas(mail, {
    FirmMailSettingsBody: {
      localPart: 'office',
      displayName: 'Synthetic',
      mailboxId: ID,
      customDomain: 'example.test',
      customLocalPart: 'office',
    },
  });
  pinSchemas(consumer, {
    LegalDetailsBody: { name: 'Synthetic Ltd', seat: null, vatRegistered: true, vatNumber: 'x' },
    SettlementBody: { lines: [{ index: 0, performedPercent: '50.00' }] },
  });
  pinSchemas(erasure, {
    ErasureRequestBody: { clientId: ID, handover: 'received' },
    ErasureId: { id: ID },
    ErasureStatusQuery: { status: 'waiting' },
  });
});
