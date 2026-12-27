// Company tax years of accounting-service and answers of tax-engine for the route tests; every number is made up.
import type { AccountingApi, TaxEngineApi } from '@taxfiller/api-types';
import { CLIENT, FIRM, MEMBER } from './firmHarness.js';
import { ENTITY } from './vatFixtures.js';

type Accounting = AccountingApi.components['schemas'];
type Engine = TaxEngineApi.components['schemas'];

export const YEAR_ID = '1f2a3b4c-5d6e-4f7a-8b9c-0d1e2f3a4b5c';

const text = { bg: 'Текст', en: 'Text' };

export function corporateYear(
  over: Partial<Accounting['CorporateYear']> = {},
): Accounting['CorporateYear'] {
  return {
    id: YEAR_ID,
    type: 'corporate_year',
    version: 3,
    firmId: FIRM,
    lock: null,
    status: { key: 'open', tone: 'info' },
    actions: [{ key: 'check', kind: 'transition', to: 'checked' }],
    data: {
      entityId: ENTITY,
      clientId: CLIENT,
      taxYear: 2026,
      entityKind: 'company',
      statements: { income: '500.00', expenses: '380.00' },
      adjustments: [{ code: 'FINES', direction: 'INCREASE', amount: '10.00', ref: null }],
      assets: [],
      otherDepreciation: '0.00',
      donations: [],
      interest: null,
      losses: [],
      openDifferences: [],
      expenseTax: null,
      advances: null,
      relief: '0.00',
      computed: null,
      checked: null,
      approved: null,
      closed: null,
      filed: null,
      reopenReason: null,
      closes: 0,
      filedBefore: false,
    },
    ...over,
  };
}

export const corporateView = (
  over: Partial<Accounting['CorporateYearView']> = {},
): Accounting['CorporateYearView'] => ({
  year: corporateYear(),
  missing: [{ code: 'previous_year_open', count: 1, blocking: false }],
  result: null,
  snapshotRevision: null,
  ...over,
});

export const snapshot: Accounting['CorporateSnapshot'] = {
  revision: 1,
  packVersion: '2026.5.0',
  packChecksum: 'abc',
  currency: 'EUR',
  totalDue: '13.00',
  checksum: 'def',
  closedAt: '2027-03-20T10:00:00Z',
  closedBy: MEMBER,
};

const basis: Engine['CorporateBasis'] = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.5.0',
  packChecksum: 'abc',
  verify: [{ key: 'form_rows', text }],
  notChecked: [],
};

export const corporateLayout: Engine['CorporateLayout'] = {
  basis,
  fileAvailable: false,
  fileNote: text,
  entityKinds: [{ code: 'company', name: text, percent: null, explanation: null, legalRef: null }],
  adjustments: [
    {
      code: 'FINES',
      name: text,
      kind: 'PERMANENT',
      enter: ['INCREASE'],
      rowIncrease: '7',
      rowDecrease: null,
      explanation: text,
      legalRef: 'ЗКПО чл. 26',
      verify: false,
    },
  ],
  assetCategories: [],
  donationKinds: [],
  socialKinds: [],
  useKinds: [],
  paymentKinds: [],
  sizes: [],
  instalments: [],
};

const advances: Engine['CorporateAdvancesResult'] = {
  basis,
  result: {
    kind: 'NONE',
    reason: text,
    legalRef: 'ЗКПО чл. 83',
    taxPercent: '10',
    forecastTax: '6.00',
    total: '0.00',
    declaration: null,
    instalments: [],
    review: null,
    findings: [],
  },
};

const withholding: Engine['CorporateWithholdingResult'] = {
  basis,
  result: {
    payments: [],
    periods: [],
    amount: '0.00',
    tax: '0.00',
    net: '0.00',
    findings: [],
    blocked: false,
  },
};

const size: Engine['CorporateSizeResult'] = {
  basis,
  result: {
    category: 'small',
    name: text,
    nextYearCategory: 'small',
    prepares: text,
    publishes: text,
    years: [{ year: 2026, ownCategory: 'small', category: 'small' }],
    audit: { required: false, passed: [], explanation: text, legalRef: 'ЗСч чл. 37' },
    legalRef: 'ЗСч чл. 19 и 20',
    findings: [],
  },
};

/** The stateless checks of tax-engine with an answer each. */
export const checks = [
  ['advances', advances],
  ['withholding', withholding],
  ['size', size],
] as const;
