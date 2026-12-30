import type { AccountingProfile } from '../../vat/model/types';
import { type Draft, type Drafts, type FormPart, type Values, draftOf } from './drafts';
import type {
  AdvancesInput,
  CorporateYearData,
  CorporateYearPatch,
  SizeInput,
  WithholdingInput,
} from './types';

/**
 * The forms of a tax year: which fields each part has, how the stored year fills them and what is sent back. The codes a
 * field offers come from the layout of the rule pack; their labels from `firm.corp.field.<part>.<name>`.
 */
const ZERO = '0.00';

const KIND: FormPart = {
  key: 'kind',
  many: false,
  must: true,
  fields: [{ name: 'entityKind', kind: 'code', required: true }],
};
const STATEMENTS: FormPart = {
  key: 'statements',
  many: false,
  fields: [
    { name: 'income', kind: 'amount', required: true, hint: true },
    { name: 'expenses', kind: 'amount', required: true, hint: true },
    { name: 'netSales', kind: 'amount', hint: true },
    { name: 'separateIncome', kind: 'amount', empty: ZERO, hint: true },
    { name: 'separateExpenses', kind: 'amount', empty: ZERO },
  ],
};
const DONATIONS: FormPart = {
  key: 'donations',
  many: true,
  fields: [
    { name: 'kind', kind: 'code', required: true },
    { name: 'amount', kind: 'amount', required: true },
    { name: 'ref', kind: 'text', hint: true },
  ],
};
const INTEREST: FormPart = {
  key: 'interest',
  many: false,
  fields: [
    { name: 'expense', kind: 'amount', required: true, hint: true },
    { name: 'allExpense', kind: 'amount', hint: true },
    { name: 'income', kind: 'amount', empty: ZERO },
    { name: 'averageDebt', kind: 'amount', hint: true },
    { name: 'averageEquity', kind: 'signed', hint: true },
  ],
};
const RELIEF: FormPart = {
  key: 'relief',
  many: false,
  fields: [{ name: 'relief', kind: 'amount', empty: ZERO, hint: true }],
};
const ADJUSTMENTS: FormPart = {
  key: 'adjustments',
  many: true,
  fields: [
    { name: 'code', kind: 'code', required: true, hidden: true },
    { name: 'direction', kind: 'code', required: true, hidden: true },
    { name: 'amount', kind: 'amount', required: true },
    { name: 'ref', kind: 'text', hint: true },
  ],
};
const ASSETS: FormPart = {
  key: 'assets',
  many: true,
  fields: [
    { name: 'ref', kind: 'text', required: true, hint: true },
    { name: 'category', kind: 'code', required: true, clears: ['option', 'limitedYears'] },
    { name: 'option', kind: 'code' },
    { name: 'taxValue', kind: 'amount', required: true },
    { name: 'accumulated', kind: 'amount', empty: ZERO, hint: true },
    { name: 'accounting', kind: 'amount', empty: ZERO, hint: true },
    { name: 'months', kind: 'whole', required: true, hint: true },
    { name: 'percent', kind: 'percent', hint: true },
    { name: 'acquiredOn', kind: 'day' },
    { name: 'limitedYears', kind: 'whole', hint: true },
  ],
};
const OTHER_ASSETS: FormPart = {
  key: 'otherAssets',
  many: false,
  fields: [{ name: 'otherDepreciation', kind: 'amount', empty: ZERO, hint: true }],
};
const LOSSES: FormPart = {
  key: 'losses',
  many: true,
  fields: [
    { name: 'year', kind: 'whole', required: true },
    { name: 'amount', kind: 'amount', required: true },
    { name: 'used', kind: 'amount', empty: ZERO, hint: true },
    { name: 'foreign', kind: 'flag', empty: false },
  ],
};
const DIFFERENCES: FormPart = {
  key: 'openDifferences',
  many: true,
  fields: [
    { name: 'code', kind: 'code', required: true },
    { name: 'amount', kind: 'amount', required: true, hint: true },
  ],
};
const EXPENSE_TAX: FormPart = {
  key: 'expenseTax',
  many: false,
  fields: [
    { name: 'representative', kind: 'amount', empty: ZERO, hint: true },
    { name: 'publicDebts', kind: 'flag', hint: true },
    { name: 'taxedByCompany', kind: 'flag', hint: true },
  ],
};
const SOCIAL: FormPart = {
  key: 'social',
  many: true,
  fields: [
    { name: 'kind', kind: 'code', required: true },
    { name: 'amount', kind: 'amount', required: true },
    { name: 'personMonths', kind: 'whole', empty: 0, hint: true },
    { name: 'ref', kind: 'text' },
  ],
};
const PERSONAL_USE: FormPart = {
  key: 'personalUse',
  many: true,
  fields: [
    // real estate has no flat share, so the way to measure is chosen again with the kind
    {
      name: 'kind',
      kind: 'code',
      required: true,
      clears: ['method', 'privateUnits', 'totalUnits'],
    },
    { name: 'cost', kind: 'amount', required: true, hint: true },
    { name: 'method', kind: 'code', required: true, clears: ['privateUnits', 'totalUnits'] },
    { name: 'privateUnits', kind: 'whole', hint: true },
    { name: 'totalUnits', kind: 'whole' },
    { name: 'ref', kind: 'text' },
  ],
};
const ADVANCES: FormPart = {
  key: 'advances',
  many: false,
  fields: [
    { name: 'kind', kind: 'code', required: true },
    { name: 'declared', kind: 'amount', empty: ZERO, hint: true },
    { name: 'paid', kind: 'amount', empty: ZERO, hint: true },
    { name: 'voluntary', kind: 'flag', empty: false },
    { name: 'yearlyInterestPercent', kind: 'percent', hint: true },
  ],
};
const FORECAST: FormPart = {
  key: 'forecast',
  many: false,
  must: true,
  fields: [
    { name: 'forecastProfit', kind: 'amount', required: true, hint: true },
    { name: 'netSalesTwoYearsBefore', kind: 'amount', hint: true },
    { name: 'foundedYear', kind: 'whole', hint: true },
    { name: 'expectedProfit', kind: 'amount', hint: true },
    { name: 'reorganised', kind: 'flag', empty: false },
    { name: 'voluntary', kind: 'flag', empty: false },
  ],
};
const PAYMENTS: FormPart = {
  key: 'payments',
  many: true,
  fields: [
    { name: 'kind', kind: 'code', required: true },
    { name: 'date', kind: 'day', required: true, hint: true },
    { name: 'amount', kind: 'amount', required: true },
    { name: 'treatyPercent', kind: 'percent', hint: true },
    { name: 'residenceProof', kind: 'flag', empty: false },
    { name: 'yearTotal', kind: 'amount', hint: true },
  ],
};
const DISTRIBUTION: FormPart = {
  key: 'distribution',
  many: false,
  fields: [
    { name: 'distributableProfit', kind: 'amount', required: true, hint: true },
    { name: 'statementsAdopted', kind: 'flag', empty: false },
    { name: 'decisionMinuted', kind: 'flag', empty: false },
  ],
};
const YEAR_ENDS: FormPart = {
  key: 'years',
  many: true,
  fields: [
    { name: 'year', kind: 'whole', required: true },
    { name: 'assets', kind: 'amount', required: true },
    { name: 'netSales', kind: 'amount', required: true },
    { name: 'staff', kind: 'whole', required: true },
  ],
};
const SIZE_FACTS: FormPart = {
  key: 'sizeFacts',
  many: false,
  fields: [
    { name: 'category', kind: 'code', hint: true },
    { name: 'publicInterest', kind: 'flag', empty: false },
    { name: 'publicBenefit', kind: 'flag', empty: false },
    { name: 'adoptionMediation', kind: 'flag', empty: false },
    { name: 'financingReceived', kind: 'amount', hint: true },
  ],
};

/** The parts of each form of the workspace. */
export const FORMS = {
  figures: [KIND, STATEMENTS, DONATIONS, INTEREST, RELIEF],
  adjustments: [ADJUSTMENTS],
  assets: [ASSETS, OTHER_ASSETS],
  losses: [LOSSES, DIFFERENCES],
  expenses: [EXPENSE_TAX, SOCIAL, PERSONAL_USE],
  advances: [ADVANCES],
  forecast: [FORECAST],
  dividends: [PAYMENTS, DISTRIBUTION],
  size: [YEAR_ENDS, SIZE_FACTS],
} as const satisfies Record<string, readonly FormPart[]>;
export type StoredForm = 'figures' | 'adjustments' | 'assets' | 'losses' | 'expenses' | 'advances';

const oneOf = (value: object | null): object[] => (value ? [value] : []);

/** What the stored year has for a part: one object or null, or a list. */
function storedIn(data: CorporateYearData, key: string): readonly object[] {
  switch (key) {
    case 'kind':
    case 'relief':
    case 'otherAssets':
      return [data];
    case 'social':
      return data.expenseTax?.social ?? [];
    case 'personalUse':
      return data.expenseTax?.personalUse ?? [];
    case 'statements':
    case 'interest':
    case 'expenseTax':
    case 'advances':
      return oneOf(data[key]);
    case 'donations':
    case 'adjustments':
    case 'assets':
    case 'losses':
    case 'openDifferences':
      return data[key];
    default:
      return [];
  }
}

/** The stored year as a form shows it. */
export const draftsOf = (form: StoredForm, data: CorporateYearData, lang: 'bg' | 'en'): Drafts =>
  Object.fromEntries(
    FORMS[form].map((part: FormPart) => {
      const rows = storedIn(data, part.key).map((value) => draftOf(part.fields, value, lang));
      return [part.key, part.many || rows.length > 0 ? rows : [draftOf(part.fields, null, lang)]];
    }),
  );

type Row = Record<string, unknown>;
const list = (values: Values, key: string): Row[] => values[key] ?? [];
const single = (values: Values, key: string): Row | null => list(values, key)[0] ?? null;
/** An amount that is a field of the year itself; an emptied one is nought. */
const amountOf = (amount: unknown): string => (typeof amount === 'string' ? amount : ZERO);

/** What saving a form changes: whole lists and whole objects, null for a set that was emptied. */
const PATCHES: Record<StoredForm, (values: Values) => Row> = {
  figures: (values) => ({
    ...single(values, 'kind'),
    statements: single(values, 'statements'),
    donations: list(values, 'donations'),
    interest: single(values, 'interest'),
    relief: amountOf(single(values, 'relief')?.relief),
  }),
  adjustments: (values) => ({ adjustments: list(values, 'adjustments') }),
  assets: (values) => ({
    assets: list(values, 'assets'),
    otherDepreciation: amountOf(single(values, 'otherAssets')?.otherDepreciation),
  }),
  losses: (values) => ({
    losses: list(values, 'losses'),
    openDifferences: list(values, 'openDifferences'),
  }),
  expenses: (values) => {
    const tax = single(values, 'expenseTax');
    const social = list(values, 'social');
    const personalUse = list(values, 'personalUse');
    const none = !tax && social.length === 0 && personalUse.length === 0;
    return { expenseTax: none ? null : { ...tax, social, personalUse } };
  },
  advances: (values) => ({ advances: single(values, 'advances') }),
};
/** The specs name exactly the fields of the schema (a test holds them together), so what was read is a patch. */
export const patchOf = (form: StoredForm, values: Values) =>
  PATCHES[form](values) as CorporateYearPatch;

type CompanyYear = AccountingProfile['data']['companyYears'][number];

/** The forecast check, filled in with what the profile and the last computation know. */
export function forecastDrafts(
  data: CorporateYearData,
  companyYears: readonly CompanyYear[],
  taxProfit: string | null,
  lang: 'bg' | 'en',
): Drafts {
  const before = companyYears.find((y) => y.year === data.taxYear - 2);
  const known = {
    netSalesTwoYearsBefore: before?.netSales ?? null,
    expectedProfit: taxProfit,
    voluntary: data.advances?.voluntary ?? null,
  };
  return { forecast: [draftOf(FORECAST.fields, known, lang)] };
}

export const advancesInput = (entityKind: string, values: Values): AdvancesInput => ({
  ...(single(values, 'forecast') as AdvancesInput),
  entityKind,
});

export const dividendDrafts = (): Drafts => ({
  payments: [],
  distribution: [draftOf(DISTRIBUTION.fields, null, 'bg')],
});

type Payment = Omit<WithholdingInput['payments'][number], 'ref'>;

/** The payments numbered in their order: a name never leaves the screen. */
export const withholdingInput = (values: Values): WithholdingInput => ({
  payments: (list(values, 'payments') as Payment[]).map((payment, i) => ({
    ...payment,
    ref: String(i + 1),
  })),
  distribution: single(values, 'distribution') as WithholdingInput['distribution'],
});

/** How many year ends the size category looks at. */
const SIZE_YEARS = 3;

/** The year ends of the profile up to the tax year, the newest first; the tax year is there even when nobody knows it. */
export function sizeDrafts(
  data: CorporateYearData,
  companyYears: readonly CompanyYear[],
  lang: 'bg' | 'en',
): Drafts {
  const known = companyYears
    .filter((y) => y.year <= data.taxYear)
    .sort((a, b) => b.year - a.year)
    .map((y) => ({ year: y.year, assets: y.assets, netSales: y.netSales, staff: y.averageStaff }));
  const own = { year: data.taxYear, netSales: data.statements?.netSales ?? null };
  const years = known.some((y) => y.year === data.taxYear) ? known : [own, ...known];
  return {
    years: years.slice(0, SIZE_YEARS).map((y) => draftOf(YEAR_ENDS.fields, y, lang)),
    sizeFacts: [draftOf(SIZE_FACTS.fields, null, lang)],
  };
}

export const sizeInput = (entityKind: string, values: Values): SizeInput => ({
  ...single(values, 'sizeFacts'),
  years: list(values, 'years') as SizeInput['years'],
  entityKind,
});

/** What a new row of a list starts with. */
export const NEW_ROW: Partial<Record<string, Draft>> = {
  assets: { months: '12' },
};
