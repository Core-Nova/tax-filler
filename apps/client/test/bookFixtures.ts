// Made-up books of a company for the tests of the bookkeeping screens (TX29); no real person, company or account.
import type {
  AccountLedger,
  AssetPlans,
  BankMovement,
  BookAccount,
  BookDesk,
  BookPeriod,
  FixedAsset,
  JournalEntry,
  MovementView,
  OpenItems,
  PeriodView,
  PostingRule,
  Suggestion,
  TrialBalance,
  YearFigures,
} from '../src/features/firm/books/model/types';
import { FIRM, MEMBER } from './firmFixtures';
import { CLIENT, ENTITY, V1, type vatBff } from './vatFixtures';

const id = (n: number) => `00000000-0000-4000-b000-${String(n).padStart(12, '0')}`;
export const BANK = id(1);
export const CUSTOMERS = id(2);
export const SALES = id(3);
export const ENTRY = id(10);
export const MOVEMENT = id(20);
export const ASSET = id(30);
export const MONTH = id(40);
export const YEAR = id(41);
export const FILE = id(50);

const record = { version: 3, firmId: FIRM, lock: null };
const owner = { entityId: ENTITY, clientId: CLIENT };
export const note = (key: string, bg: string, en = bg) => ({ key, text: { bg, en } });
const none = { debit: '0.00', credit: '0.00' };

export const account = (
  accountId: string,
  code: string,
  over: Partial<BookAccount['data']> = {},
  status: BookAccount['status']['key'] = 'active',
): BookAccount => ({
  ...record,
  id: accountId,
  type: 'book_account',
  status: { key: status, label: `Status ${status}`, tone: 'success' },
  actions: [],
  data: {
    ...owner,
    code,
    name: `Сметка ${code}`,
    nameEn: `Account ${code}`,
    type: 'asset',
    role: null,
    taxTag: null,
    currency: null,
    parentCode: null,
    verify: false,
    origin: 'list',
    ...over,
  },
});

export const chart = [
  account(CUSTOMERS, '411', { role: 'receivable', verify: true }),
  account(BANK, '503', { role: 'bank' }),
  account(SALES, '702', { type: 'income' }),
];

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

export const entry = (
  over: Partial<JournalEntry['data']> = {},
  status: 'draft' | 'posted' = 'draft',
  entryId = ENTRY,
): JournalEntry => ({
  ...record,
  id: entryId,
  type: 'journal_entry',
  status: { key: status, label: `Status ${status}`, tone: 'neutral' },
  actions: [],
  data: {
    ...owner,
    entryDate: '2026-11-05',
    description: 'Sample sale',
    document: null,
    source: 'vat_entry',
    origin: {
      ref: MOVEMENT,
      rule: 'vat_sale',
      ruleName: { bg: 'Продажба', en: 'Sale' },
      reasons: [note('rule_unconfirmed', 'Правилото е по обичайна практика.')],
    },
    currency: 'EUR',
    number: status === 'draft' ? null : 7,
    total: '120.00',
    lines: [line(CUSTOMERS, '411', '120.00', '0.00'), line(SALES, '702', '0.00', '120.00')],
    reversalOf: null,
    reversedBy: null,
    createdBy: MEMBER,
    postedBy: status === 'draft' ? null : MEMBER,
    postedAt: status === 'draft' ? null : '2026-11-06T08:00:00Z',
    ...over,
  },
});

export const movement = (
  over: Partial<BankMovement['data']> = {},
  status: BankMovement['status']['key'] = 'open',
): BankMovement => ({
  ...record,
  id: MOVEMENT,
  type: 'bank_movement',
  status: { key: status, label: `Status ${status}`, tone: 'info' },
  actions: [],
  data: {
    ...owner,
    accountId: BANK,
    statementId: FILE,
    position: 0,
    bookingDate: '2026-11-06',
    valueDate: null,
    amount: '100.00',
    currency: 'EUR',
    bookAmount: null,
    counterpartyName: 'Sample Trade Ltd',
    counterpartyIban: null,
    reference: 'INV-1',
    entryKey: null,
    ...over,
  },
});

export const movementView = (over: Partial<MovementView> = {}): MovementView => ({
  movement: movement(),
  matches: [],
  left: '100.00',
  seenBefore: false,
  ...over,
});

const openItem = {
  entryId: ENTRY,
  lineNo: 1,
  accountId: CUSTOMERS,
  accountCode: '411',
  partnerId: null,
  partnerName: 'Sample Trade Ltd',
  documentNumber: 'INV-1',
  date: '2026-11-05',
  dueOn: null,
  amount: '120.00',
  remaining: '120.00',
  days: 25,
  band: 'to_30' as const,
};

export const suggestion = (over: Partial<Suggestion> = {}): Suggestion => ({
  item: openItem,
  amount: '100.00',
  score: 80,
  reasons: [note('reference', 'Номерът на документа е в основанието.')],
  ...over,
});

export const asset = (
  over: Partial<FixedAsset['data']> = {},
  status: 'active' | 'disposed' = 'active',
): FixedAsset => ({
  ...record,
  id: ASSET,
  type: 'fixed_asset',
  status: { key: status, label: `Status ${status}`, tone: 'success' },
  actions: [],
  data: {
    ...owner,
    inventoryNumber: 'A-1',
    name: 'Sample computer',
    acquiredOn: '2026-10-01',
    inUseFrom: null,
    cost: '1200.00',
    assetAccountId: BANK,
    depreciationAccountId: CUSTOMERS,
    expenseAccountId: SALES,
    accounting: { from: '2026-11', months: 24, residual: '0.00' },
    tax: null,
    depreciatedBefore: '0.00',
    document: null,
    disposal: null,
    ...over,
  },
});

const planYear = (year: number, amount: string, aboveCap = false) => ({
  year,
  months: 12,
  amount,
  accumulated: amount,
  left: '0.00',
  aboveCap,
});

export const plans: AssetPlans = {
  accounting: [planYear(2026, '100.00')],
  tax: [planYear(2026, '600.00', true), planYear(2027, '600.00')],
  monthly: '50.00',
  booked: '0.00',
  carrying: '1200.00',
  notChecked: [note('tax_rate_cap', 'Нормата не е сверена.')],
};

export function period(
  status: BookPeriod['status']['key'] = 'open',
  actions: [string, BookPeriod['status']['key']][] = [['check', 'checked']],
  data: Partial<BookPeriod['data']> = {},
  type: 'book_month' | 'book_year' = 'book_month',
): BookPeriod {
  const month = type === 'book_month';
  return {
    ...record,
    id: month ? MONTH : YEAR,
    type,
    status: { key: status, label: `Status ${status}`, tone: 'info' },
    actions: actions.map(([key, to]) => ({ key, kind: 'transition', to })),
    data: {
      ...owner,
      period: month ? '2026-11' : '2026',
      checked: null,
      approved: null,
      closed: null,
      filed: null,
      reopenReason: null,
      closes: 0,
      confirmed: [],
      ...data,
    },
  };
}

export const point = (key: string, blocking = true, count = 1) => ({
  point: note(key, `Точка ${key}`, `Point ${key}`),
  count,
  blocking,
});

export const desk = (over: Partial<BookDesk> = {}): BookDesk => ({
  entityId: ENTITY,
  period: '2026-11',
  month: period(),
  checklist: [point('draft_entries', true, 2), point('previous_open', false)],
  balanced: true,
  vat: null,
  payrollVisible: false,
  payroll: null,
  drafts: 2,
  bankOpen: 1,
  ...over,
});

export const yearView = (over: Partial<PeriodView> = {}): PeriodView => ({
  period: period('open', [['check', 'checked']], {}, 'book_year'),
  checklist: [point('result_not_carried'), point('confirm_inventory')],
  balance: { ...emptyBalance },
  snapshotRevision: null,
  ...over,
});

const emptyBalance: TrialBalance = {
  from: '2026-11',
  to: '2026-11',
  currency: 'EUR',
  rows: [],
  opening: none,
  turnover: none,
  closing: none,
  balanced: true,
};

export const balance: TrialBalance = {
  ...emptyBalance,
  rows: [
    {
      accountId: CUSTOMERS,
      code: '411',
      name: 'Сметка 411',
      type: 'asset',
      role: 'receivable',
      taxTag: null,
      opening: none,
      turnover: { debit: '120.00', credit: '0.00' },
      closing: { debit: '120.00', credit: '0.00' },
    },
  ],
  turnover: { debit: '120.00', credit: '120.00' },
  balanced: false,
};

const bands = {
  not_due: '0.00',
  to_30: '120.00',
  to_60: '0.00',
  to_90: '0.00',
  to_365: '0.00',
  over_365: '0.00',
};

export const openItems: OpenItems = {
  asOf: '2026-11-30',
  currency: 'EUR',
  receivable: '120.00',
  payable: '0.00',
  partners: [
    {
      partnerId: null,
      partnerName: 'Sample Trade Ltd',
      total: '120.00',
      bands,
      items: [openItem],
    },
  ],
};

export const figures: YearFigures = {
  year: 2026,
  currency: 'EUR',
  income: '500.00',
  expense: '200.00',
  result: '300.00',
  resultCarried: false,
  assets: '900.00',
  liabilities: '100.00',
  equity: '500.00',
  tags: [{ tag: 'fine', amount: '20.00', accounts: ['609'] }],
  depreciation: {
    accounting: '100.00',
    tax: '600.00',
    notChecked: [note('tax_rate_cap', 'Нормата не е сверена.')],
  },
  accounts: [],
};

export const ledger: AccountLedger = {
  accountId: CUSTOMERS,
  code: '411',
  name: 'Сметка 411',
  currency: 'EUR',
  from: '2026-01',
  to: '2026-12',
  opening: none,
  turnover: { debit: '120.00', credit: '0.00' },
  closing: { debit: '120.00', credit: '0.00' },
  items: [
    {
      entryId: ENTRY,
      lineNo: 1,
      number: 7,
      date: '2026-11-05',
      description: 'Sample sale',
      documentNumber: null,
      source: 'vat_entry',
      partnerId: null,
      partnerName: null,
      against: ['702'],
      debit: '120.00',
      credit: '0.00',
      balance: '120.00',
    },
  ],
  nextCursor: null,
};

export const rule = (over: Partial<PostingRule> = {}): PostingRule => ({
  key: 'vat_sale',
  source: 'vat_entry',
  selector: null,
  optional: false,
  version: 0,
  name: { bg: 'Продажба', en: 'Sale' },
  description: { bg: 'Продажби от дневника', en: 'Sales of the ledger' },
  enabled: true,
  accounts: {},
  lines: [
    { key: 'customer', side: 'debit', account: '411', amounts: ['gross'], partner: true },
    { key: 'income', side: 'credit', account: '702', amounts: ['base'], partner: false },
  ],
  verify: true,
  ...over,
});

type Answers = Parameters<typeof vatBff>[0];
export const B = `${V1}/books`;

/** The answers of books that are started: the chart, an empty journal and the month. */
export const bookAnswers = (more: Answers = {}): Answers => ({
  [`GET ${B}/chart`]: { body: { items: chart, truncated: false } },
  [`GET ${B}/entries?`]: { body: { items: [], nextCursor: null } },
  [`GET ${B}/companies/${ENTITY}/months/`]: { body: desk() },
  [`GET ${B}/months/${MONTH}/history`]: { body: { items: [], nextCursor: null } },
  ...more,
});
