import type { FirmMe } from '@taxfiller/api-types';
import { fireEvent, screen as dom } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import type {
  AccountingProfile,
  Ledger,
  VatColumn,
  VatEntry,
  VatFinding,
  VatLayout,
  VatMonthView,
  VatPeriod,
  VatReturn,
} from '../src/features/firm/vat/model/types';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { FIRM, MEMBER, fakeApi, me, record } from './firmFixtures';

export const CLIENT = '00000000-0000-4000-8000-0000000000c1';
export const ENTITY = '00000000-0000-4000-8000-0000000000e1';
export const PERIOD = '00000000-0000-4000-8000-0000000000d1';
export const OTHER = '00000000-0000-4000-8000-0000000000a2';
/** Obviously not a real number (nine zeros). */
export const VAT_NUMBER = 'BG000000000';
export const V1 = '/api/firm/v1';

const text = (bg: string, en: string) => ({ bg, en });

const TOTALS: Record<string, string> = { '11': '9', '17': '9', '12': '10', '18': '10' };

const column = (number: string, amount: boolean, total = TOTALS[number]): VatColumn => ({
  column: number,
  field: `02-${number}`,
  name: text(`Колона ${number}`, `Column ${number}`),
  amount,
  cell: null,
  inTotalOf: total ?? null,
  verify: false,
});

/** A layout with made-up names and few columns; the real one comes from the rule pack. */
export const layout: VatLayout = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.3.0',
  packChecksum: 'abc',
  firstPeriod: '2026-01',
  lastPeriod: '2026-12',
  sales: [column('5', false), ...['9', '10', '11', '12', '17', '18'].map((n) => column(n, true))],
  purchases: ['9', '10', '11', '12', '13'].map((n) => ({ ...column(n, true), inTotalOf: null })),
  documentTypes: [
    {
      code: '01',
      name: text('Фактура', 'Invoice'),
      ledgers: ['SALES', 'PURCHASES'],
      returnLedgers: ['SALES', 'PURCHASES'],
      until: null,
      verify: false,
    },
    {
      code: '07',
      name: text('Митническа декларация', 'Customs declaration'),
      ledgers: ['PURCHASES'],
      returnLedgers: ['PURCHASES'],
      until: null,
      verify: false,
    },
  ],
  operationKinds: [],
  cells: [
    {
      cell: '33',
      field: '01-33',
      name: text('Коефициент', 'Coefficient'),
      entered: true,
      explanation: text('Попълва се от човек', 'Filled in by a person'),
      verify: false,
    },
  ],
  rates: [{ rate: '20', name: text('20 %', '20%'), legalRef: 'ref' }],
  registrationKinds: [
    { code: 'mandatory', name: text('Задължителна', 'Mandatory'), verify: false },
  ],
  expenseKinds: [],
  noVatReasons: [],
  rules: [],
  verify: [],
};

export function period(
  status: VatPeriod['status']['key'] = 'open',
  actions: [string, VatPeriod['status']['key']][] = [['check', 'checked']],
  data: Partial<VatPeriod['data']> = {},
): VatPeriod {
  return {
    id: PERIOD,
    type: 'vat_period',
    version: 4,
    firmId: FIRM,
    lock: null,
    status: { key: status, label: `Status ${status}`, tone: 'info' },
    actions: actions.map(([key, to]) => ({ key, kind: 'transition', to })),
    data: {
      entityId: ENTITY,
      clientId: CLIENT,
      period: '2026-11',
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
  };
}

/** The id of the n-th made-up entry. */
export const entryId = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;

export function entry(
  n: number,
  data: Partial<VatEntry['data']> = {},
  status: VatEntry['status']['key'] = 'ready',
): VatEntry {
  return {
    id: entryId(n),
    type: 'vat_entry',
    version: 2,
    firmId: FIRM,
    lock: null,
    status: { key: status, label: `Status ${status}`, tone: 'neutral' },
    actions: [
      { key: 'exclude', kind: 'transition', to: 'excluded', label: 'Exclude' },
      { key: 'delete', kind: 'delete' },
    ],
    data: {
      periodId: PERIOD,
      entityId: ENTITY,
      clientId: CLIENT,
      ledger: 'sales',
      documentType: '01',
      documentNumber: `INV-${String(n)}`,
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

export const finding = (over: Partial<VatFinding>): VatFinding => ({
  code: 'row.rate',
  severity: 'warning',
  text: text('Проверете реда', 'Check the row'),
  ...over,
});

const cell = (number: string, amount: string, verify = false) => ({
  cell: number,
  name: text(`Клетка ${number}`, `Cell ${number}`),
  amount,
  entered: number === '33',
  explanation: text(`Сбор за ${number}`, `Sum of ${number}`),
  verify,
});

export function computed(over: Partial<VatReturn> = {}): VatReturn {
  return {
    currency: 'EUR',
    packVersion: '2026.3.0',
    packChecksum: 'abc',
    blocked: false,
    cells: [
      cell('11', '100.00'),
      cell('21', '20.00', true),
      cell('33', '1.00'),
      cell('50', '20.00'),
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
    findings: [],
    verify: [],
    notChecked: [],
    ...over,
  };
}

export const monthView = (over: Partial<VatMonthView> = {}): VatMonthView => ({
  period: period(),
  sales: {
    counts: { ready: 1, draft: 1 },
    duplicates: 0,
    totals: { '11': '100.00', '12': '20.00' },
  },
  purchases: { counts: {}, duplicates: 0, totals: {} },
  missing: [],
  return: computed(),
  engineProblem: null,
  snapshotRevision: null,
  ...over,
});

export const profile = (over: Partial<AccountingProfile['data']> = {}): AccountingProfile => ({
  id: '00000000-0000-4000-8000-0000000000f7',
  type: 'accounting_profile',
  version: 5,
  firmId: FIRM,
  lock: null,
  status: { key: 'active', tone: 'success' },
  actions: [],
  data: {
    entityId: ENTITY,
    clientId: CLIENT,
    vatRegistrations: [
      { vatNumber: VAT_NUMBER, ground: 'mandatory', from: '2020-01-01', to: null },
    ],
    vatSettings: [],
    creditCoefficients: [],
    branches: [],
    representatives: [],
    payroll: [],
    companyYears: [],
    firstInactiveYear: null,
    ...over,
  },
});

export interface Sent {
  method: string;
  path: string;
  body: unknown;
  headers: Headers;
}
type Answer =
  { status?: number; body: unknown } | ((sent: Sent) => { status?: number; body: unknown });

/**
 * A BFF for the tests: answers by `METHOD /path` (the longest key the address starts with), 404 for the rest, and keeps
 * what was asked. A key without a query also answers the address with one.
 */
export function vatBff(answers: Record<string, Answer>): Sent[] {
  const sent: Sent[] = [];
  const keys = Object.keys(answers).sort((a, b) => b.length - a.length);
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const call = { method, path, body, headers: new Headers(init.headers) };
    sent.push(call);
    const key = keys.find((k) => `${method} ${path}`.startsWith(k));
    const answer = key ? answers[key] : undefined;
    const { status = 200, body: out } = (typeof answer === 'function' ? answer(call) : answer) ?? {
      status: 404,
      body: { code: 'not_found' },
    };
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(out), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  return sent;
}

export const refusal = (status: number, code: string, more: Record<string, unknown> = {}) => ({
  status,
  body: { type: 'about:blank', title: 'Refused', status, code, ...more },
});

/** The answers of a month that opens: its view, the layout, the last day and the entries of each ledger. */
export function monthAnswers(
  view: VatMonthView = monthView(),
  rows: Partial<Record<Ledger, VatEntry[]>> = {},
): Record<string, Answer> {
  return {
    [`GET ${V1}/vat/periods/${PERIOD}/view`]: { body: view },
    [`GET ${V1}/vat/layout`]: { body: layout },
    [`GET ${V1}/vat/due/2026-11`]: {
      body: {
        period: '2026-11',
        due: { date: '2026-12-14', statutory: '2026-12-13', verify: true },
      },
    },
    [`GET ${V1}/vat/entries?`]: ({ path }) => {
      const ledger = path.includes('ledger=sales') ? 'sales' : 'purchases';
      return { body: { items: rows[ledger] ?? [], nextCursor: null } };
    },
  };
}

export const ACCOUNTANT = ['firm.read', 'client.read', 'accounting.read', 'accounting.write'];

/** Renders a VAT screen for a member; the records come from the fake firm API, the accounting from `vatBff`. */
export function renderVat(
  ui: ReactElement,
  {
    permissions = [...ACCOUNTANT, 'accounting.close'],
    api = {},
    platform = createFakePlatform(),
  }: { permissions?: FirmMe['permissions']; api?: Partial<FirmApi>; platform?: FakePlatform } = {},
) {
  const company = record({ id: ENTITY, type: 'entity', data: { name: 'Sample Company Ltd' } });
  const get = vi.fn(() => Promise.resolve(company));
  return renderDom(
    <PlatformProvider adapters={platform}>
      <FirmProvider me={me({ permissions })} api={fakeApi({ get, ...api })}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}

export const click = (id: string) => fireEvent.click(dom.getByTestId(id));
export const typeIn = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
