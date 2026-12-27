// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayrollFirmScreen } from '../src/features/firm/payroll/components/PayrollFirmScreen';
import type { MonthItem } from '../src/features/firm/payroll/model/types';
import { ClientAccounting } from '../src/features/firm/vat/components/ClientAccounting';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { record, screen } from './firmFixtures';
import {
  ABSENCE,
  CONTRACT,
  PAYROLL_CLOSER,
  PAYROLL_READER,
  PERSON,
  RUN,
  absence,
  contract,
  due,
  layout,
  listedPerson,
  person,
  totals,
} from './payrollFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import {
  CLIENT,
  ENTITY,
  V1,
  click,
  profile,
  refusal,
  renderVat,
  typeIn,
  vatBff,
} from './vatFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const one = screen([
  {
    key: 'entities',
    items: [record({ id: ENTITY, type: 'entity', data: { name: 'Sample Company Ltd' } })],
  },
] as never);

const page = (...items: unknown[]) => ({ body: { items, nextCursor: null } });
const month = (over: Partial<MonthItem> = {}): MonthItem => ({
  id: RUN,
  period: '2026-11',
  status: { key: 'open', label: 'В работа', tone: 'info' },
  due: due('contributions_payment_monthly'),
  closes: 0,
  currency: 'EUR',
  totals: totals(),
  state: {
    missing: [{ code: 'person_identifier', count: 1, blocking: true }],
    blockingFindings: 2,
    warnings: 0,
    stale: true,
  },
  ...over,
});

const employer = { hasEmployees: true, activityCode: '62', from: '2026-01-01' };
const answers = () => ({
  [`GET ${V1}/accounting-profiles?`]: page(profile({ payroll: [employer] })),
  [`GET ${V1}/vat/months?`]: page(),
  [`GET ${V1}/payroll/layout`]: { body: layout },
  [`GET ${V1}/payroll/months?`]: page(month()),
  [`GET ${V1}/payroll/people?`]: page(listedPerson()),
  [`GET ${V1}/payroll/people/${PERSON}`]: { body: person() },
  [`GET ${V1}/payroll/contracts?`]: page(contract()),
  [`GET ${V1}/payroll/absences?`]: page(absence()),
  [`GET ${V1}/payroll/civil-payments?`]: page(),
});

const show = (permissions = PAYROLL_CLOSER) =>
  renderVat(<ClientAccounting screen={one} entityId={undefined} />, { permissions });
const ready = (id: string) => waitFor(() => dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;

const setWidth = (width: number) => {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  fireEvent(window, new Event('resize'));
};

beforeEach(() => {
  setFlagOverride('firm.accounting', true);
  setFlagOverride('firm.payroll', true);
  setWidth(1280);
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  setFlagOverride('firm.accounting', undefined);
  setFlagOverride('firm.payroll', undefined);
  setWidth(0);
});

describe('payroll in the Accounting tab of a client', () => {
  it('shows the employer, the months with what stops them, the people and the absences', async () => {
    vatBff(answers());
    const { container } = show();
    await ready('payroll-month-2026-11');
    await ready('payroll-absences-list');
    expect(text(`payroll-month-blocked-${RUN}`)).toContain('личен номер: 1');
    expect(text('payroll-month-2026-11')).toContain('2 340,00 €');
    await ready('payroll-employer-facts');
    expect(text('payroll-people-list')).toContain('Sample Worker');
    expect(dom.getByTestId('payroll-calendar')).toBeTruthy();
    expect(text(`payroll-absence-${ABSENCE}`)).toContain('Болничен, работодател');
    expect(hierarchyProblems(container)).toEqual([]);
    click('payroll-month-2026-11');
    expect(push).toHaveBeenCalledWith(`/firm/payroll/${RUN}`);
  });

  it('is not there, and nothing is asked, without the right or the flag', async () => {
    const sent = vatBff(answers());
    show(['firm.read', 'client.read', 'accounting.read']);
    await ready('client-accounting');
    expect(dom.queryByTestId('payroll-heading')).toBeNull();
    expect(sent.filter((c) => c.path.includes('/payroll/'))).toEqual([]);
  });

  it('shows only payroll to a member who may read only payroll', async () => {
    const sent = vatBff(answers());
    show(['firm.read', 'client.read', 'accounting.payroll.read']);
    await ready('payroll-people-list');
    expect(dom.queryByTestId('payroll-employer-facts')).toBeNull();
    expect(sent.filter((c) => c.path.includes('/vat/'))).toEqual([]);
  });

  it('shows a person with a masked number, and changes nothing without the right', async () => {
    vatBff(answers());
    show(PAYROLL_READER);
    await ready('payroll-people-list');
    click(`payroll-person-${PERSON}`);
    await ready('payroll-person-masked');
    expect(text('payroll-person-masked')).toContain('******0000');
    expect(dom.queryByTestId('payroll-person-edit')).toBeNull();
    expect(dom.queryByTestId('payroll-contract-add')).toBeNull();
  });

  it('saves a new person once and goes on to the contract', async () => {
    const sent = vatBff({
      ...answers(),
      [`POST ${V1}/payroll/people`]: { status: 201, body: person() },
    });
    show();
    await ready('payroll-person-add');
    click('payroll-person-add');
    click('payroll-person-save');
    expect(sent.some((c) => c.method === 'POST')).toBe(false);
    typeIn('payroll-person-firstName', 'Sample');
    typeIn('payroll-person-lastName', 'Worker');
    typeIn('payroll-person-identifier', '0000000000');
    click('payroll-person-birthGroup-AFTER_1959');
    click('payroll-person-save');
    await ready('payroll-contract-form');
    const post = sent.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ entityId: ENTITY, identifier: '0000000000' });
    expect(post?.headers.get('idempotency-key')).toBeTruthy();
    expect(dom.queryByDisplayValue('0000000000')).toBeNull();
  });

  it('records an agreement from a date with only what it changes', async () => {
    const sent = vatBff({
      ...answers(),
      [`POST ${V1}/payroll/contracts/${CONTRACT}/amendments`]: { body: contract() },
    });
    show();
    await ready('payroll-people-list');
    click(`payroll-person-${PERSON}`);
    await ready(`payroll-contract-amend-${CONTRACT}`);
    click(`payroll-contract-amend-${CONTRACT}`);
    await ready('payroll-amend-form');
    typeIn('payroll-amend-from', '01.12.2026');
    click('payroll-amend-save');
    await ready('payroll-amend-same');
    typeIn('payroll-contract-basicPay', '1700');
    click('payroll-amend-save');
    await waitFor(() => {
      expect(sent.find((c) => c.method === 'POST')?.body).toEqual({
        from: '2026-12-01',
        changes: { basicPay: '1700.00', agreementNumber: null },
      });
    });
  });

  it('explains the split of a sick note, asks for no diagnosis and confirms a delete', async () => {
    vatBff({
      ...answers(),
      [`DELETE ${V1}/payroll/absences/${ABSENCE}`]: refusal(409, 'payroll_month_locked', {
        months: ['2026-11'],
      }),
    });
    const { container } = show();
    await ready(`payroll-absence-${ABSENCE}`);
    click(`payroll-absence-${ABSENCE}`);
    await ready('payroll-absence-form');
    expect(text('payroll-absence-split')).toContain('НОИ');
    expect(text('payroll-absence-privacy')).toContain('Не пиши диагноза');
    expect(dangerWithoutConfirm(container)).toEqual([]);
  });
});

const row = (n: number, over: object) => ({
  entityId: `00000000-0000-4000-8000-00000000010${String(n)}`,
  clientId: CLIENT,
  entityName: `Company ${String(n)}`,
  runId: null,
  status: null,
  checkedBy: null,
  computed: false,
  blocked: false,
  ...over,
});
const status = (key: string) => ({ key, label: `Status ${key}`, tone: 'info' });
const showFirm = () =>
  renderVat(<PayrollFirmScreen month="2026-11" onMonth={vi.fn()} />, {
    permissions: PAYROLL_CLOSER,
  });

describe('this month across the firm', () => {
  const firmMonth = {
    period: '2026-11',
    due: [due('contributions_payment_monthly'), due('declaration_1_monthly')],
    items: [
      row(1, {}),
      row(2, { runId: RUN, status: status('open'), computed: true, blocked: true }),
    ],
    truncated: false,
  };
  it('groups the employers by step, says the last days and what has errors', async () => {
    vatBff({ [`GET ${V1}/payroll/months/2026-11`]: { body: firmMonth } });
    const { container } = showFirm();
    await ready('payroll-due-list');
    expect(text('payroll-due-contributions_payment_monthly')).toContain('28');
    expect(container.textContent).toContain('Неотворени (1)');
    expect(container.textContent).toContain('В работа (1)');
    expect(container.textContent).toContain('има пречки');
  });

  it('says why it is empty and offers to try again when it cannot be read', async () => {
    vatBff({ [`GET ${V1}/payroll/months/2026-11`]: { body: { ...firmMonth, items: [] } } });
    const first = showFirm();
    await waitFor(() => {
      expect(first.container.textContent).toContain('Няма фирми, които са работодатели');
    });
    first.unmount();
    vatBff({ [`GET ${V1}/payroll/months/2026-11`]: refusal(503, 'accounting_unavailable') });
    showFirm();
    await ready('firm-error');
  });
});
