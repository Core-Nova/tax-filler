import type {
  Absence,
  ComputedPay,
  Contract,
  ContractInput,
  DeclarationData,
  DueDate,
  ListedPerson,
  PayrollFinding,
  PayrollLayout,
  PayrollRun,
  Payslip,
  PayslipSummary,
  Person,
  RunTotals,
  RunView,
} from '../src/features/firm/payroll/model/types';
import { FIRM, MEMBER } from './firmFixtures';
import { ACCOUNTANT, CLIENT, ENTITY, V1, type vatBff } from './vatFixtures';

/** Payroll records for the screen tests. Every name, number and code is made up; the real codes come from the rule pack. */
export const RUN = '00000000-0000-4000-8000-0000000000b1';
export const PERSON = '00000000-0000-4000-8000-0000000000b2';
export const CONTRACT = '00000000-0000-4000-8000-0000000000b3';
export const CONTRACT_2 = '00000000-0000-4000-8000-0000000000b4';
export const ABSENCE = '00000000-0000-4000-8000-0000000000b5';

export const PAYROLL_READER = [...ACCOUNTANT, 'accounting.payroll.read'];
export const PAYROLL_WRITER = [...PAYROLL_READER, 'accounting.payroll.write'];
export const PAYROLL_CLOSER = [...PAYROLL_WRITER, 'accounting.payroll.close'];

export const said = (bg: string, en = bg) => ({ bg, en });
const code = (key: string, name: string) => ({
  code: key,
  name: said(name),
  legalRef: null,
  verify: false,
});
const envelope = { version: 3, firmId: FIRM, lock: null };
type Actions = PayrollRun['actions'];

export const totals = (over: Partial<RunTotals> = {}): RunTotals => ({
  people: 2,
  gross: '3000.00',
  nonTaxable: '0.00',
  employeeContributions: '400.00',
  tax: '260.00',
  deductions: '0.00',
  net: '2340.00',
  employerContributions: '570.00',
  employerCost: '3570.00',
  accounts: [
    { account: 'social', amount: '600.00' },
    { account: 'health', amount: '240.00' },
    { account: 'tax', amount: '260.00' },
  ],
  ...over,
});

export function run(
  status: PayrollRun['status']['key'] = 'open',
  actions: Actions = [{ key: 'check', kind: 'transition', to: 'checked' }],
  data: Partial<PayrollRun['data']> = {},
): PayrollRun {
  return {
    ...envelope,
    id: RUN,
    type: 'payroll_run',
    status: { key: status, label: `Status ${status}`, tone: 'info' },
    actions,
    data: {
      entityId: ENTITY,
      clientId: CLIENT,
      period: '2026-11',
      paidIn: null,
      notAccrued: false,
      taxPaid: [],
      computed: {
        at: '2026-12-03T10:00:00Z',
        by: MEMBER,
        currency: 'EUR',
        blocked: false,
        totals: totals(),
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
  };
}

export const slip = (over: Partial<PayslipSummary> = {}): PayslipSummary => ({
  ref: CONTRACT,
  kind: 'employment',
  personId: PERSON,
  personName: 'Sample Worker',
  contractNumber: '7',
  gross: '1500.00',
  employeeContributions: '200.00',
  tax: '130.00',
  net: '1170.00',
  employerCost: '1785.00',
  blocked: false,
  ...over,
});
const SECOND = { ref: CONTRACT_2, personName: 'Second Worker', contractNumber: '8' };

export const finding = (over: Partial<PayrollFinding> = {}): PayrollFinding => ({
  code: 'P90',
  severity: 'blocks_filing',
  ref: CONTRACT,
  field: '21',
  column: null,
  text: said('Измислена грешка', 'A made-up error'),
  legalRef: null,
  ...over,
});

export const view = (over: Partial<RunView> = {}): RunView => ({
  run: run(),
  missing: [],
  stale: false,
  snapshotRevision: null,
  payslips: [slip(), slip(SECOND)],
  findings: [],
  verify: [{ key: 'v1', text: said('Непотвърдено правило', 'An unconfirmed rule') }],
  notChecked: [{ key: 'n1', text: said('Непроверено нещо', 'A thing not checked') }],
  hasCorrection: false,
  ...over,
});

export const layout: PayrollLayout = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.5.0',
  packChecksum: 'abc',
  periods: [],
  months: [],
  daysOff: [{ date: '2026-11-02', name: said('Почивка'), substitute: false, verify: false }],
  rates: [],
  insuredKinds: [
    { code: '01', name: said('Служител'), computed: true, floor: true, category: null },
  ],
  professionGroups: [],
  floors: [],
  activities: [{ code: '62', name: said('Измислена дейност'), percents: {} }],
  payItems: [code('BONUS', 'Премия'), code('OVERTIME', 'Извънреден труд')],
  absences: [code('SICK_EMPLOYER', 'Болничен, работодател'), code('PAID_LEAVE', 'Платен отпуск')],
  deductions: [code('LOAN', 'Заем')],
  civilKinds: [code('OTHER', 'Друга работа')],
  declaration1: [
    { field: '1', name: said('Месец') },
    { field: '21', name: said('Осигурителен доход') },
  ],
  declaration6: [{ field: '7', name: said('Измислена вноска') }],
  paymentKinds: [code('5', 'Измислено плащане')],
  rules: [
    { code: 'P91', severity: 'BLOCKS_FILING', text: said('Правило от пакета'), legalRef: null },
  ],
  fileNote: said('Няма файл'),
  verify: [],
  notChecked: [],
};

export const due = (rule: DueDate['rule'], verify = false): DueDate => ({
  rule,
  title: said(`Срок ${rule}`),
  date: '2026-12-28',
  statutory: '2026-12-25',
  legalRef: null,
  verify,
});

export const input = (over: Partial<ContractInput> = {}): ContractInput => ({
  contractId: CONTRACT,
  personId: PERSON,
  personName: 'Sample Worker',
  contractNumber: '7',
  entered: false,
  input: {},
  ...over,
});
export const secondInput = (over: Partial<ContractInput> = {}): ContractInput =>
  input({
    contractId: CONTRACT_2,
    personName: 'Second Worker',
    contractNumber: '8',
    ...over,
  });

const pack = { currency: 'EUR', packVersion: '2026.5.0', packChecksum: 'abc' };

export const pay = (over: Partial<ComputedPay> = {}): ComputedPay => ({
  pack,
  blocked: false,
  days: { working: 20, contract: 20, worked: 18, insured: 20 },
  lines: [
    {
      kind: 'BASIC',
      name: said('Основна заплата'),
      days: 18,
      base: '1500.00',
      percent: null,
      amount: '1350.00',
      insurable: true,
      taxable: true,
      paid: true,
      explanation: said('За 18 от 20 дни'),
      legalRef: null,
    },
  ],
  insurable: {
    pay: '500.00',
    floorFullMonth: '700.00',
    floor: '700.00',
    cap: '2000.00',
    capLeft: '2000.00',
    amount: '700.00',
    reason: 'FLOOR',
  },
  contributions: [
    {
      kind: 'PENSION',
      name: said('Пенсии'),
      base: '700.00',
      employerPercent: '8.00',
      employeePercent: '6.00',
      employer: '56.00',
      employee: '42.00',
      explanation: said('Измислен процент'),
      legalRef: null,
    },
  ],
  tax: {
    taxable: '1350.00',
    contributions: '42.00',
    relief: '0.00',
    base: '1308.00',
    percent: '10.00',
    amount: '130.80',
    withheld: '130.80',
    explanation: said('Процент от основата'),
    legalRef: null,
  },
  totals: totals({ net: '1177.20' }),
  findings: [],
  verify: [],
  notChecked: [],
  ...over,
});

export const payslip = (over: Partial<Payslip> = {}): Payslip => ({
  ref: CONTRACT,
  kind: 'employment',
  personId: PERSON,
  personName: 'Sample Worker',
  contractNumber: '7',
  positionName: null,
  parts: [],
  absences: [
    {
      kind: 'SICK_EMPLOYER',
      days: 2,
      continuation: false,
      insuredElsewhere: false,
      dailyPay: '50.00',
    },
  ],
  pay: pay(),
  civil: null,
  ...over,
});

export const declarations = (over: Partial<DeclarationData> = {}): DeclarationData => ({
  revision: null,
  declarations: {
    pack,
    blocked: false,
    declaration1: [{ ref: CONTRACT, fields: { '21': '700.00', '1': '11' } }],
    declaration6: [
      {
        paymentKind: '5',
        period: '2026-11',
        amounts: { '7': '98.00' },
        date: '2026-11-30',
        correction: null,
      },
    ],
    accounts: [],
    fileAvailable: false,
    fileNote: said('Няма файл за НАП', 'No file for the tax office'),
    findings: [],
    verify: [],
    notChecked: [],
  },
  correction: null,
  ...over,
});

type Answers = Parameters<typeof vatBff>[0];

/** The answers of a payroll month that opens. */
export const runAnswers = (
  shown: RunView = view(),
  inputs = [input(), secondInput()],
): Answers => ({
  [`GET ${V1}/payroll/runs/${RUN}/view`]: { body: shown },
  [`GET ${V1}/payroll/runs/${RUN}/inputs`]: { body: { items: inputs } },
  [`GET ${V1}/payroll/runs/${RUN}/payslips/${CONTRACT}`]: {
    body: { revision: null, currency: 'EUR', packVersion: '2026.5.0', payslip: payslip() },
  },
  [`GET ${V1}/payroll/runs/${RUN}/declarations`]: { body: declarations() },
  [`GET ${V1}/payroll/layout`]: { body: layout },
  [`GET ${V1}/payroll/due/2026-11`]: {
    body: {
      period: '2026-11',
      items: [
        due('contributions_payment_monthly'),
        due('employment_tax_payment_monthly'),
        due('declaration_1_monthly', true),
      ],
    },
  },
});

export const listedPerson = (): ListedPerson => ({
  ...envelope,
  id: PERSON,
  type: 'payroll_person',
  status: { key: 'active', label: 'Active', tone: 'success' },
  actions: [],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    firstName: 'Sample',
    middleName: null,
    lastName: 'Worker',
    birthGroup: 'AFTER_1959',
  },
});

export const person = (over: Partial<Person['data']> = {}): Person => ({
  ...listedPerson(),
  actions: [{ key: 'archive', kind: 'transition', to: 'archived', label: 'Archive' }],
  data: {
    ...listedPerson().data,
    identifierKind: 'personal_number',
    identifierMasked: '******0000',
    reducedCapacity: false,
    pensioner: false,
    pensionByChoice: false,
    notes: null,
    ...over,
  },
});

export const contract = (over: Partial<Contract['data']> = {}): Contract => ({
  ...envelope,
  id: CONTRACT,
  type: 'payroll_contract',
  status: { key: 'recorded', label: 'Recorded', tone: 'neutral' },
  actions: [],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    personId: PERSON,
    number: '7',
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
    ...over,
  },
});

export const absence = (over: Partial<Absence['data']> = {}): Absence => ({
  ...envelope,
  id: ABSENCE,
  type: 'payroll_absence',
  status: { key: 'recorded', label: 'Recorded', tone: 'neutral' },
  actions: [{ key: 'delete', kind: 'delete' }],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    contractId: CONTRACT,
    kind: 'SICK_EMPLOYER',
    from: '2026-11-03',
    to: '2026-11-04',
    continuation: false,
    insuredElsewhere: false,
    dailyPay: '50.00',
    ...over,
  },
});
