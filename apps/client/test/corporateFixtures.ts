import type {
  AdjustmentOption,
  AdvancesResult,
  CorporateBasis,
  CorporateLayout,
  CorporateLine,
  CorporateOption,
  CorporateResult,
  CorporateYear,
  CorporateYearData,
  CorporateYearView,
  SizeResult,
  WithholdingResult,
} from '../src/features/firm/corporate/model/types';
import { FIRM, MEMBER } from './firmFixtures';
import { CLIENT, ENTITY, V1, profile } from './vatFixtures';

/** Company tax for the client tests. Names, articles and figures are made up; the real ones come from the rule pack. */
export const YEAR = '00000000-0000-4000-8000-0000000000b1';
export const BASE = `${V1}/corporate`;

const text = (bg: string, en: string) => ({ bg, en });
const ARTICLE = 'чл. 1 (пример)';

const basis: CorporateBasis = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.5.0',
  packChecksum: 'abc',
  verify: [
    { key: 'form_rows', text: text('Редовете са от стария образец', 'Rows are of the old form') },
  ],
  notChecked: [
    { key: 'other', text: text('Друг данък не се смята', 'Another tax is not computed') },
  ],
};

const option = (
  code: string,
  bg: string,
  over: Partial<CorporateOption> = {},
): CorporateOption => ({
  code,
  name: text(bg, `${code} en`),
  percent: null,
  explanation: text(`За ${bg}`, `About ${code}`),
  legalRef: ARTICLE,
  ...over,
});

const adjustment = (
  code: string,
  kind: AdjustmentOption['kind'],
  over: Partial<AdjustmentOption> = {},
): AdjustmentOption => ({
  code,
  name: text(`Корекция ${code}`, `Adjustment ${code}`),
  kind,
  enter: ['INCREASE'],
  rowIncrease: '7',
  rowDecrease: null,
  explanation: text(`Защо ${code}`, `Why ${code}`),
  legalRef: ARTICLE,
  verify: false,
  ...over,
});

export const corporateLayout: CorporateLayout = {
  basis,
  fileAvailable: false,
  fileNote: text('Файл не се създава.', 'No file is made.'),
  entityKinds: [
    option('company', 'Дружество', { percent: '10' }),
    option('sole_trader', 'Търговец'),
  ],
  adjustments: [
    adjustment('FINES', 'PERMANENT', { verify: true }),
    adjustment('UNPAID', 'TEMPORARY', { enter: ['INCREASE', 'DECREASE'] }),
    adjustment('DEPRECIATION', 'RECALCULATED', { enter: [] }),
  ],
  assetCategories: [
    { code: 'IV', name: text('Компютри', 'Computers'), percent: '50', minYears: null, options: [] },
    {
      code: 'VI',
      name: text('Права', 'Rights'),
      percent: null,
      minYears: 3,
      options: [],
    },
  ],
  donationKinds: [option('listed', 'Изброени лица', { percent: '10' })],
  socialKinds: [option('insurance', 'Застраховки')],
  useKinds: [option('vehicle', 'Автомобил', { percent: '50' }), option('real_estate', 'Имот')],
  paymentKinds: [option('dividend', 'Дивидент', { percent: '5' })],
  sizes: [option('micro', 'Микро'), option('small', 'Малко')],
  instalments: [
    {
      kind: 'QUARTERLY',
      name: text('Тримесечни', 'Quarterly'),
      netSalesAbove: '0.00',
      legalRef: ARTICLE,
    },
  ],
};

const line = (
  section: CorporateLine['section'],
  key: string,
  amount: string,
  over: Partial<CorporateLine> = {},
): CorporateLine => ({
  section,
  key,
  ref: null,
  formCode: null,
  formRow: null,
  name: text(`Ред ${key}`, `Line ${key}`),
  source: null,
  percent: null,
  amount,
  entered: false,
  difference: null,
  explanation: text(`Обяснение ${key}`, `Explanation ${key}`),
  legalRef: ARTICLE,
  verify: false,
  ...over,
});

const day = (ruleKey: string, due: string, effectiveDue = due) => ({
  ruleKey,
  title: text(`Срок ${ruleKey}`, `Deadline ${ruleKey}`),
  period: '2026',
  due,
  effectiveDue,
  legalRef: ARTICLE,
});

type Return = CorporateResult['result'];
export const corporateResult = (over: Partial<Return> = {}): CorporateResult => ({
  basis,
  entityKind: 'company',
  returnForm: '1010',
  fileAvailable: false,
  fileNote: text('Файл не се създава.', 'No file is made.'),
  result: {
    summary: {
      accountingResult: '1200.00',
      increases: '100.00',
      decreases: '0.00',
      taxResult: '1300.00',
      taxProfit: '1300.00',
      taxLoss: '0.00',
      lossUsed: '0.00',
      taxPercent: '10',
      tax: '130.00',
      relief: '0.00',
      annualTax: '130.00',
      advancesPaid: '0.00',
      toPay: '130.00',
      overpaid: '0.00',
      expenseTax: '0.00',
      interest: '0.00',
      totalDue: '130.00',
    },
    workingPaper: [
      line('TAX', 'TAX', '130.00', { source: '1300.00', percent: '10', formRow: '9' }),
      line('ACCOUNTS', 'INCOME', '5000.00', { entered: true, formCode: '0100' }),
      line('INCREASES', 'FINES', '100.00', { difference: 'PERMANENT', verify: true, ref: 'акт 1' }),
    ],
    assets: [
      {
        ref: 'Сървър',
        category: 'IV',
        taxValue: '300.00',
        highestPercent: '50',
        percent: '50',
        months: 12,
        depreciation: '150.00',
        accumulated: '150.00',
        left: '150.00',
      },
    ],
    losses: [],
    differences: [],
    interest: null,
    due: [day('annual_return', '2027-06-30')],
    findings: [],
    blocked: false,
    ...over,
  },
});

export const yearData = (over: Partial<CorporateYearData> = {}): CorporateYearData => ({
  entityId: ENTITY,
  clientId: CLIENT,
  taxYear: 2026,
  entityKind: 'company',
  statements: {
    income: '5000.00',
    expenses: '3800.00',
    netSales: '4900.00',
    separateIncome: '0.00',
    separateExpenses: '0.00',
  },
  adjustments: [{ code: 'FINES', direction: 'INCREASE', amount: '100.00', ref: 'акт 1' }],
  assets: [
    {
      ref: 'Сървър',
      category: 'IV',
      option: null,
      taxValue: '300.00',
      accumulated: '0.00',
      accounting: '100.00',
      months: 12,
      percent: null,
      acquiredOn: '2026-01-05',
      limitedYears: null,
    },
  ],
  otherDepreciation: '0.00',
  donations: [],
  interest: null,
  losses: [],
  openDifferences: [],
  expenseTax: null,
  advances: null,
  relief: '0.00',
  computed: {
    at: '2027-02-10T09:00:00Z',
    by: MEMBER,
    currency: 'EUR',
    totalDue: '130.00',
    taxLoss: '0.00',
    blocked: false,
    stale: false,
  },
  checked: null,
  approved: null,
  closed: null,
  filed: null,
  reopenReason: null,
  closes: 0,
  filedBefore: false,
  ...over,
});

type Status = CorporateYear['status']['key'];
export const corporateYear = (
  status: Status = 'open',
  actions: [string, Status][] = [['check', 'checked']],
  data: Partial<CorporateYearData> = {},
): CorporateYear => ({
  id: YEAR,
  type: 'corporate_year',
  version: 4,
  firmId: FIRM,
  lock: null,
  status: { key: status, label: `Status ${status}`, tone: 'info' },
  actions: [
    ...(status === 'open' ? [{ key: 'delete', kind: 'delete' as const }] : []),
    ...actions.map(([key, to]) => ({ key, kind: 'transition' as const, to })),
  ],
  data: yearData(data),
});

export const yearView = (over: Partial<CorporateYearView> = {}): CorporateYearView => ({
  year: corporateYear(),
  missing: [],
  result: corporateResult(),
  snapshotRevision: null,
  ...over,
});

/** The answers a tax year needs to open. */
export const yearAnswers = (view: CorporateYearView = yearView()) => ({
  [`GET ${BASE}/years/${YEAR}/view`]: { body: view },
  [`GET ${BASE}/layout`]: { body: corporateLayout },
  [`GET ${V1}/accounting-profiles?`]: { body: { items: [profile()], nextCursor: null } },
});

export const advancesAnswer: AdvancesResult = {
  basis,
  result: {
    kind: 'QUARTERLY',
    reason: text('Заради продажбите: тримесечни', 'By the sales: quarterly'),
    legalRef: ARTICLE,
    taxPercent: '10',
    forecastTax: '60.00',
    total: '45.00',
    declaration: day('declaration', '2026-04-15'),
    instalments: [{ period: '2026-Q1', amount: '15.00', due: day('quarter', '2026-04-15') }],
    review: {
      expectedProfit: '1300.00',
      expectedTax: '130.00',
      declared: '45.00',
      interestBase: '52.50',
      changeAdvised: true,
      changeBy: day('change', '2026-11-15', '2026-11-16'),
    },
    findings: [],
  },
};

export const withholdingAnswer: WithholdingResult = {
  basis,
  result: {
    payments: [
      {
        ref: '1',
        kind: 'dividend',
        name: text('Дивидент', 'Dividend'),
        period: '2026-Q2',
        amount: '1000.00',
        percent: '5',
        treatyApplied: false,
        tax: '50.00',
        net: '950.00',
        explanation: text('Данък върху сумата', 'Tax on the amount'),
        legalRef: ARTICLE,
      },
    ],
    periods: [{ period: '2026-Q2', tax: '50.00', due: [day('withholding', '2026-07-31')] }],
    yearly: [day('treaty_relief_declaration', '2027-03-31')],
    amount: '1000.00',
    tax: '50.00',
    net: '950.00',
    findings: [],
    blocked: false,
  },
};

export const sizeAnswer: SizeResult = {
  basis,
  result: {
    category: 'small',
    name: text('Малко предприятие', 'Small enterprise'),
    nextYearCategory: 'small',
    prepares: text('Съкратен баланс', 'Short balance sheet'),
    publishes: text('Баланс', 'Balance sheet'),
    years: [{ year: 2026, ownCategory: 'small', category: 'small' }],
    audit: {
      required: false,
      passed: [],
      explanation: text('Няма одит', 'No audit'),
      legalRef: ARTICLE,
    },
    legalRef: ARTICLE,
    findings: [],
  },
};
