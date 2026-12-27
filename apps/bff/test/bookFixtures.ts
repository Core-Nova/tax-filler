// Books of accounting-service and statements of document-service for the bookkeeping route tests; everything is made up.
import type { AccountingApi, DocumentApi, TaxEngineApi } from '@taxfiller/api-types';
import { CLIENT, FIRM, MEMBER } from './firmHarness.js';
import { ENTITY } from './vatFixtures.js';

type Accounting = AccountingApi.components['schemas'];

export const BANK_ACCOUNT = 'a1b2c3d4-0001-4a00-8a00-000000000001';
export const CUSTOMERS = 'a1b2c3d4-0002-4a00-8a00-000000000002';
export const ENTRY_ID = 'a1b2c3d4-0003-4a00-8a00-000000000003';
export const MOVEMENT = 'a1b2c3d4-0004-4a00-8a00-000000000004';
export const ASSET = 'a1b2c3d4-0005-4a00-8a00-000000000005';
export const MONTH_ID = 'a1b2c3d4-0006-4a00-8a00-000000000006';
export const STATEMENT = 'a1b2c3d4-0007-4a00-8a00-000000000007';
export const IBAN = 'BG00TEST00000000000001';
export const IBAN_2 = 'BG00TEST00000000000002';

const record = { version: 2, firmId: FIRM, lock: null };
const text = { bg: 'Текст', en: 'Text' };

export const account = (
  over: Partial<Accounting['BookAccountData']> = {},
  id = CUSTOMERS,
): Accounting['BookAccount'] => ({
  ...record,
  id,
  type: 'book_account',
  status: { key: 'active', tone: 'success' },
  actions: [{ key: 'close', kind: 'transition', to: 'closed' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    code: '411',
    name: 'Клиенти',
    nameEn: 'Customers',
    type: 'asset',
    role: 'receivable',
    taxTag: null,
    currency: null,
    parentCode: null,
    verify: true,
    origin: 'list',
    ...over,
  },
});

const line = (accountId: string, accountCode: string, debit: string, credit: string) => ({
  accountId,
  accountCode,
  debit,
  credit,
  partnerId: null,
  partnerName: null,
  dueOn: null,
  note: null,
  currency: null,
  currencyAmount: null,
});

export const journalEntry = (
  over: Partial<Accounting['JournalEntryData']> = {},
  status: 'draft' | 'posted' = 'draft',
): Accounting['JournalEntry'] => ({
  ...record,
  id: ENTRY_ID,
  type: 'journal_entry',
  status: { key: status, tone: status === 'draft' ? 'neutral' : 'success' },
  actions: status === 'draft' ? [{ key: 'post', kind: 'transition', to: 'posted' }] : [],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    entryDate: '2026-11-05',
    description: '0000000042',
    document: null,
    source: 'vat_entry',
    origin: {
      ref: MOVEMENT,
      rule: 'vat_sale',
      ruleName: text,
      reasons: [{ key: 'rule_unconfirmed', text }],
    },
    currency: 'EUR',
    number: status === 'draft' ? null : 1,
    total: '120.00',
    lines: [line(CUSTOMERS, '411', '120.00', '0.00'), line(BANK_ACCOUNT, '503', '0.00', '120.00')],
    reversalOf: null,
    reversedBy: null,
    createdBy: MEMBER,
    postedBy: null,
    postedAt: null,
    ...over,
  },
});

export const movement = (
  over: Partial<Accounting['BankMovementData']> = {},
  status: 'open' | 'partly' | 'matched' | 'ignored' = 'open',
): Accounting['BankMovement'] => ({
  ...record,
  id: MOVEMENT,
  type: 'bank_movement',
  status: { key: status, tone: 'info' },
  actions: [{ key: 'ignore', kind: 'transition', to: 'ignored' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    accountId: BANK_ACCOUNT,
    statementId: STATEMENT,
    position: 0,
    bookingDate: '2026-11-06',
    valueDate: null,
    amount: '120.00',
    currency: 'EUR',
    bookAmount: null,
    counterpartyName: 'Sample Trade Ltd',
    counterpartyIban: null,
    reference: '0000000042',
    entryKey: null,
    ...over,
  },
});

export const movementView = (): Accounting['BankMovementView'] => ({
  movement: movement(),
  matches: [],
  left: '120.00',
  seenBefore: false,
});

export const asset = (): Accounting['FixedAsset'] => ({
  ...record,
  id: ASSET,
  type: 'fixed_asset',
  status: { key: 'active', tone: 'success' },
  actions: [{ key: 'dispose', kind: 'transition', to: 'disposed' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    inventoryNumber: 'A-1',
    name: 'Компютър',
    acquiredOn: '2026-10-01',
    inUseFrom: '2026-10-01',
    cost: '1200.00',
    assetAccountId: BANK_ACCOUNT,
    depreciationAccountId: BANK_ACCOUNT,
    expenseAccountId: CUSTOMERS,
    accounting: { from: '2026-11', months: 24, residual: '0.00' },
    tax: null,
    depreciatedBefore: '0.00',
    document: null,
    disposal: null,
  },
});

export const bookMonth = (
  period = '2026-11',
  over: Partial<Accounting['BookPeriodData']> = {},
): Accounting['BookPeriod'] => ({
  ...record,
  id: MONTH_ID,
  type: 'book_month',
  status: { key: 'open', tone: 'info' },
  actions: [{ key: 'check', kind: 'transition', to: 'checked' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    period,
    checked: null,
    approved: null,
    closed: null,
    filed: null,
    reopenReason: null,
    closes: 0,
    confirmed: [],
    ...over,
  },
});

const none = { debit: '0.00', credit: '0.00' };

export const monthView = (
  over: Partial<Accounting['BookPeriodView']> = {},
): Accounting['BookPeriodView'] => ({
  period: bookMonth(),
  checklist: [{ point: { key: 'draft_entries', text }, count: 2, blocking: true }],
  balance: {
    from: '2026-11',
    to: '2026-11',
    currency: 'EUR',
    rows: [],
    opening: none,
    turnover: none,
    closing: none,
    balanced: true,
  },
  snapshotRevision: null,
  ...over,
});

type Transaction = DocumentApi.components['schemas']['BankTransaction'];

const transaction = (amount: string, over: Partial<Transaction> = {}): Transaction => ({
  bookingDate: '2026-11-06',
  valueDate: '2026-11-06',
  amount,
  currency: 'EUR',
  counterpartyName: 'Sample Trade Ltd',
  reference: '0000000042',
  ...over,
});

/** A read statement file: one statement per IBAN, each with the given amounts. */
export const statementFile = (
  accounts: Record<string, string[]>,
): DocumentApi.components['schemas']['FileStatement'] => ({
  fileId: STATEMENT,
  importedAt: '2026-12-01T08:00:00Z',
  format: 'camt.053',
  parserVersion: '1',
  statements: Object.entries(accounts).map(([iban, amounts]) => ({
    iban,
    currency: 'EUR',
    periodFrom: '2026-11-01',
    periodTo: '2026-11-30',
    openingBalance: '0.00',
    closingBalance: '0.00',
    transactions: amounts.map((amount) => transaction(amount)),
  })),
});

type File = DocumentApi.components['schemas']['File'];

export const statementRecord = (
  status: 'received' | 'reviewed' | 'booked' = 'reviewed',
  data: Partial<DocumentApi.components['schemas']['FileData']> = {},
): File => ({
  ...record,
  id: STATEMENT,
  type: 'file',
  status: { key: status, tone: 'success' },
  actions: [],
  data: {
    clientId: CLIENT,
    entityId: ENTITY,
    kind: 'bank_statements',
    year: 2026,
    name: 'statement.xml',
    source: 'upload',
    contentType: 'application/xml',
    size: 100,
    shared: false,
    uploadedBy: MEMBER,
    folder: '2026/bank_statements',
    ...data,
  },
});

/** The lists of the pack's company tax; the BFF reads the asset categories and the version. */
export const corporateLayout: TaxEngineApi.components['schemas']['CorporateLayout'] = {
  basis: {
    taxYear: 2026,
    currency: 'EUR',
    packVersion: '2026.4.0',
    packChecksum: 'abc',
    verify: [],
    notChecked: [],
  },
  fileAvailable: false,
  fileNote: text,
  entityKinds: [],
  adjustments: [],
  assetCategories: [
    { code: 'IV', name: text, percent: '50', minYears: null, options: [] },
    { code: 'VI', name: text, percent: null, minYears: 3, options: [] },
  ],
  donationKinds: [],
  socialKinds: [],
  useKinds: [],
  paymentKinds: [],
  sizes: [],
  instalments: [],
};
