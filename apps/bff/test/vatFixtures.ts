// Records of accounting-service and answers of tax-engine for the VAT route tests; every name and number is made up.
import type { AccountingApi, TaxEngineApi } from '@taxfiller/api-types';
import { CLIENT, FIRM, MEMBER } from './firmHarness.js';

type Accounting = AccountingApi.components['schemas'];
type Engine = TaxEngineApi.components['schemas'];

export const ENTITY = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
export const ENTITY_2 = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';
export const PERIOD = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
export const ENTRY = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
export const PROFILE = '0e1f2a3b-4c5d-4e6f-8a7b-8c9d0e1f2a3b';
export const VAT_NUMBER = 'BG000000000';

const record = { version: 3, firmId: FIRM, lock: null };

export function period(
  month = '2026-11',
  over: Partial<Accounting['VatPeriod']> = {},
  data: Partial<Accounting['VatPeriodData']> = {},
): Accounting['VatPeriod'] {
  return {
    ...record,
    id: PERIOD,
    type: 'vat_period',
    status: { key: 'open', tone: 'info' },
    actions: [{ key: 'check', kind: 'transition', to: 'checked' }],
    data: {
      entityId: ENTITY,
      clientId: CLIENT,
      period: month,
      enteredCells: {},
      carriedCredit: null,
      checked: null,
      approved: null,
      closed: null,
      filed: null,
      reopenReason: null,
      closes: 0,
      filedBefore: false,
      ...data,
    },
    ...over,
  };
}

export function profile(
  entityId = ENTITY,
  registrations: Accounting['VatRegistration'][] = [
    { vatNumber: VAT_NUMBER, ground: 'mandatory', from: '2020-01-01', to: null },
  ],
): Accounting['AccountingProfile'] {
  return {
    ...record,
    id: PROFILE,
    type: 'accounting_profile',
    status: { key: 'active', tone: 'success' },
    actions: [],
    data: {
      entityId,
      clientId: CLIENT,
      vatRegistrations: registrations,
      vatSettings: [],
      creditCoefficients: [],
      branches: [],
      representatives: [],
      payroll: [],
      companyYears: [],
      firstInactiveYear: null,
    },
  };
}

export function entry(
  data: Partial<Accounting['VatEntryData']> = {},
  status: 'draft' | 'ready' | 'excluded' = 'ready',
): Accounting['VatEntry'] {
  return {
    ...record,
    id: ENTRY,
    type: 'vat_entry',
    status: { key: status, tone: 'neutral' },
    actions: [{ key: 'mark_draft', kind: 'transition', to: 'draft' }],
    data: {
      periodId: PERIOD,
      entityId: ENTITY,
      clientId: CLIENT,
      ledger: 'sales',
      documentType: '01',
      documentNumber: '0000000042',
      documentDate: '2026-11-05',
      partnerId: 'BG111111111',
      partnerName: 'Sample Trade Ltd',
      amounts: { '11': '100.00', '12': '20.00' },
      acceptDuplicate: false,
      duplicates: 0,
      source: 'typed',
      needsPerson: [],
      createdBy: MEMBER,
      ...data,
    },
  };
}

const text = { bg: 'Текст', en: 'Text' };

export const computedReturn: Accounting['VatReturn'] = {
  currency: 'EUR',
  packVersion: '2026.3.0',
  packChecksum: 'abc',
  blocked: true,
  cells: [
    { cell: '20', name: text, amount: '20.00', entered: false, explanation: text, verify: false },
  ],
  sales: { rows: 1, columns: { '11': '100.00' } },
  purchases: { rows: 0, columns: {} },
  viesRequired: false,
  vies: [],
  outcome: {
    outcome: 'to_pay',
    payable: '20.00',
    refundRequested: '0.00',
    carriedBefore: '0.00',
    carriedAfter: '0.00',
  },
  findings: [
    { code: 'row.rate', severity: 'blocks_filing', ledger: 'sales', row: 1, entryId: ENTRY, text },
    { code: 'row.date', severity: 'warning', text },
  ],
  verify: [],
  notChecked: [],
};

export const view = (
  over: Partial<Accounting['VatMonthView']> = {},
): Accounting['VatMonthView'] => ({
  period: period(),
  sales: { counts: { ready: 1 }, duplicates: 0, totals: { '11': '100.00' } },
  purchases: { counts: {}, duplicates: 0, totals: {} },
  missing: [{ code: 'draft_entries', count: 2, blocking: true }],
  return: computedReturn,
  engineProblem: null,
  snapshotRevision: null,
  ...over,
});

const fileRow = (
  number: number,
  documentNumber: string,
  amounts: Record<string, string>,
): Engine['VatLedgerRow'] => ({
  number,
  documentType: '01',
  documentNumber,
  documentDate: '2026-11-07',
  partnerId: 'BG111111111',
  partnerName: 'Sample Trade Ltd',
  amounts,
});

/** A package of two sales (the first is the entry above, without the zeros in front) and one purchase. */
export const readFiles = (
  over: Partial<Engine['VatReadResult']> = {},
): Engine['VatReadResult'] => ({
  period: '2026-11',
  currency: 'EUR',
  vatNumber: VAT_NUMBER,
  registrantName: 'Sample Company Ltd',
  declarantName: 'Sample Person',
  sales: [fileRow(1, '42', { '11': '100.00' }), fileRow(2, '43', { '11': '10.05', '12': '2.01' })],
  purchases: [fileRow(1, '900', { '10': '7.50' })],
  vies: [],
  callOff: [],
  declaredCells: { '20': '22.01' },
  findings: [
    {
      code: 'file.sum',
      severity: 'WARNING',
      ledger: 'SALES',
      row: 2,
      rowRef: null,
      column: '11',
      cell: null,
      file: 'PRODAGBI.TXT',
      text,
      legalRef: null,
    },
  ],
  ...over,
});

export const deadlines = (month: string, due: string, effectiveDue: string | null = due) => ({
  taxYear: Number(month.slice(0, 4)),
  currency: 'EUR',
  packVersion: '2026.3.0',
  packChecksum: 'abc',
  nonWorkingDaysApplied: false,
  penalties: [],
  obligations: [],
  corrections: [],
  events: [],
  facts: [],
  holidays: null,
  deadlines: [
    {
      ruleKey: 'vat_return_monthly',
      title: text,
      serviceKeys: ['vat_monthly'],
      entityKinds: ['company'],
      period: month,
      due,
      effectiveDue,
      legalRef: 'ЗДДС чл. 125, ал. 5',
      penalty: null,
      verify: false,
    },
  ],
});
