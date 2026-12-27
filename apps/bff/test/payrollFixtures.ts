// Payroll records of accounting-service for the payroll route tests; every name and number is made up.
import type { AccountingApi } from '@taxfiller/api-types';
import { CLIENT, FIRM, MEMBER } from './firmHarness.js';
import { ENTITY } from './vatFixtures.js';

type Accounting = AccountingApi.components['schemas'];

export const RUN = '1f2a3b4c-5d6e-4f7a-8b9c-0d1e2f3a4b5c';
export const RUN_BEFORE = '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d';
export const PERSON = '3b4c5d6e-7f8a-4b9c-8d1e-2f3a4b5c6d7e';
export const CONTRACT = '4c5d6e7f-8a9b-4c0d-9e2f-3a4b5c6d7e8f';
export const CONTRACT_2 = '5d6e7f8a-9b0c-4d1e-8f3a-4b5c6d7e8f9a';

const record = { version: 3, firmId: FIRM, lock: null };
const text = { bg: 'Текст', en: 'Text' };

export const totals: Accounting['PayrollRunTotals'] = {
  people: 1,
  gross: '1590.00',
  nonTaxable: '0.00',
  employeeContributions: '219.10',
  tax: '137.09',
  deductions: '0.00',
  net: '1233.81',
  employerContributions: '300.83',
  employerCost: '1890.83',
  accounts: [
    { account: 'social', amount: '313.23' },
    { account: 'tax', amount: '137.09' },
  ],
};

export function run(
  month = '2026-11',
  over: Partial<Accounting['PayrollRun']> = {},
  data: Partial<Accounting['PayrollRunData']> = {},
): Accounting['PayrollRun'] {
  return {
    ...record,
    id: RUN,
    type: 'payroll_run',
    status: { key: 'open', tone: 'info' },
    actions: [{ key: 'check', kind: 'transition', to: 'checked' }],
    data: {
      entityId: ENTITY,
      clientId: CLIENT,
      period: month,
      paidIn: null,
      notAccrued: false,
      taxPaid: [],
      computed: {
        at: '2026-12-03T10:00:00Z',
        by: MEMBER,
        currency: 'EUR',
        blocked: false,
        totals,
      },
      checked: null,
      approved: null,
      closed: null,
      filed: null,
      reopenReason: null,
      closes: 0,
      filedBefore: false,
      filedRevision: null,
      ...data,
    },
    ...over,
  };
}

export const person = (): Accounting['PayrollPerson'] => ({
  ...record,
  id: PERSON,
  type: 'payroll_person',
  status: { key: 'active', tone: 'success' },
  actions: [{ key: 'archive', kind: 'transition', to: 'archived' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    firstName: 'Sample',
    middleName: null,
    lastName: 'Worker',
    birthGroup: 'AFTER_1959',
    identifierKind: 'personal_number',
    identifierMasked: '******0000',
    reducedCapacity: false,
    pensioner: false,
    pensionByChoice: false,
    notes: null,
  },
});

export const contract = (): Accounting['PayrollContract'] => ({
  ...record,
  id: CONTRACT,
  type: 'payroll_contract',
  status: { key: 'recorded', tone: 'neutral' },
  actions: [],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    personId: PERSON,
    number: '1',
    signedOn: '2026-01-02',
    startedOn: '2026-01-05',
    endedOn: null,
    main: true,
    registerStartedOn: null,
    registerEndedOn: null,
    terms: [
      {
        from: '2026-01-05',
        basicPay: '1500.00',
        statutoryDailyHours: '8',
        agreedDailyHours: '8',
        insuredKind: '01',
        category: 3,
      },
    ],
  },
});

export const line = (
  ref = CONTRACT,
  over: Partial<Accounting['PayslipSummary']> = {},
): Accounting['PayslipSummary'] => ({
  ref,
  kind: 'employment',
  personId: PERSON,
  personName: 'Sample Worker',
  contractNumber: '1',
  gross: '1590.00',
  employeeContributions: '219.10',
  tax: '137.09',
  net: '1233.81',
  employerCost: '1890.83',
  blocked: false,
  ...over,
});

export const sheet = (
  items: Accounting['PayslipSummary'][],
  revision: number | null = null,
): Accounting['PayslipList'] => ({ revision, currency: 'EUR', items, totals });

export const runView = (
  over: Partial<Accounting['PayrollRunView']> = {},
): Accounting['PayrollRunView'] => ({
  run: run(),
  missing: [{ code: 'person_identifier', count: 1, blocking: true }],
  stale: true,
  snapshotRevision: null,
  payslips: [line()],
  findings: [
    {
      code: 'P01',
      severity: 'blocks_filing',
      ref: CONTRACT,
      field: '21',
      column: null,
      text,
      legalRef: null,
    },
    {
      code: 'P11',
      severity: 'warning',
      ref: CONTRACT,
      field: null,
      column: null,
      text,
      legalRef: null,
    },
  ],
  verify: [],
  notChecked: [],
  hasCorrection: false,
  ...over,
});

const deadline = (ruleKey: string, due: string, effectiveDue: string | null) => ({
  ruleKey,
  title: text,
  serviceKeys: ['payroll_monthly'],
  entityKinds: ['company'],
  period: '2026-11',
  due,
  effectiveDue,
  legalRef: 'ref',
  penalty: null,
  verify: ruleKey === 'declaration_6_monthly',
});

export const payrollDeadlines = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.5.0',
  packChecksum: 'abc',
  nonWorkingDaysApplied: true,
  penalties: [],
  obligations: [],
  corrections: [],
  events: [],
  facts: [],
  holidays: null,
  deadlines: [
    deadline('contributions_payment_monthly', '2026-12-25', '2026-12-28'),
    deadline('declaration_6_monthly', '2026-12-25', null),
    deadline('vat_return_monthly', '2026-12-14', '2026-12-14'),
  ],
};
