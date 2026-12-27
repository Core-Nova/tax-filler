// @vitest-environment jsdom
import { screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientAccounting } from '../src/features/firm/vat/components/ClientAccounting';
import { VatFirmScreen } from '../src/features/firm/vat/components/VatFirmScreen';
import type { VatFirmMonth, VatMonthItem } from '../src/features/firm/vat/model/types';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { record, screen } from './firmFixtures';
import { hierarchyProblems } from './support/buttonHierarchy';
import {
  ACCOUNTANT,
  CLIENT,
  ENTITY,
  PERIOD,
  V1,
  VAT_NUMBER,
  click,
  computed,
  layout,
  period,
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

const SECOND = '00000000-0000-4000-8000-0000000000e2';
const company = (id: string, name: string) => record({ id, type: 'entity', data: { name } });
const clientScreen = (...entities: ReturnType<typeof company>[]) =>
  screen([{ key: 'entities', items: entities }] as never);
const one = clientScreen(company(ENTITY, 'Sample Company Ltd'));
const text = (id: string) => dom.getByTestId(id).textContent;

const due = { date: '2026-12-14', statutory: '2026-12-14', verify: false };
const month = (over: Partial<VatMonthItem> = {}): VatMonthItem => ({
  id: PERIOD,
  period: '2026-11',
  status: { key: 'open', label: 'В работа', tone: 'info' },
  due,
  closes: 0,
  result: {
    outcome: computed().outcome,
    currency: 'EUR',
    missing: [{ code: 'draft_entries', count: 3, blocking: true }],
    blockingFindings: 2,
    warnings: 1,
    engineProblem: null,
  },
  ...over,
});

const answers = (items: VatMonthItem[] = [month()], stored: unknown[] = [profile()]) => ({
  [`GET ${V1}/accounting-profiles?`]: { body: { items: stored, nextCursor: null } },
  [`GET ${V1}/vat/layout`]: { body: layout },
  [`GET ${V1}/vat/months?`]: { body: { items, nextCursor: null } },
});

beforeEach(() => {
  setFlagOverride('firm.accounting', true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  setFlagOverride('firm.accounting', undefined);
});

describe('the Accounting tab of a client', () => {
  it('shows the profile and each month with its result and what blocks it', async () => {
    vatBff(answers());
    const { container } = renderVat(<ClientAccounting screen={one} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('vat-month-2026-11'));
    await waitFor(() => {
      expect(text('vat-profile-facts')).toContain('Задължителна');
    });
    expect(text('vat-profile-facts')).toContain(VAT_NUMBER);
    expect(text('vat-month-2026-11')).toContain('ДДС за внасяне');
    expect(text(`vat-month-blocked-${PERIOD}`)).toContain('3');
    expect(text(`vat-month-blocked-${PERIOD}`)).toContain('2');
    expect(hierarchyProblems(container)).toEqual([]);
    click('vat-month-2026-11');
    expect(push).toHaveBeenCalledWith(`/firm/vat/${PERIOD}`);
  });

  it('says so when a result could not be read, without guessing it', async () => {
    vatBff(answers([month({ result: null, due: null })]));
    renderVat(<ClientAccounting screen={one} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('vat-month-2026-11'));
    expect(text('vat-month-2026-11')).toContain('не може да се прочете');
    expect(text('vat-month-2026-11')).toContain('Срокът не е известен');
  });

  it('opens a month, and says why when the company was not registered then', async () => {
    let registered = false;
    const sent = vatBff({
      ...answers([]),
      [`POST ${V1}/vat/periods`]: () =>
        registered ? { status: 201, body: period() } : refusal(409, 'not_vat_registered'),
    });
    renderVat(<ClientAccounting screen={one} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('vat-months-empty'));
    typeIn('vat-open-month-field', '13.2026');
    click('vat-open-month-go');
    expect(sent.some((c) => c.method === 'POST')).toBe(false);
    typeIn('vat-open-month-field', '11.2026');
    click('vat-open-month-go');
    await waitFor(() => {
      expect(text('vat-open-month-notice')).toContain('не е регистрирана');
    });
    expect(sent.find((c) => c.method === 'POST')?.body).toEqual({
      entityId: ENTITY,
      period: '2026-11',
    });
    registered = true;
    click('vat-open-month-go');
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(`/firm/vat/${PERIOD}`);
    });
  });

  it('fills in a profile where there is none, and has no months before that', async () => {
    const sent = vatBff({
      ...answers([], []),
      [`POST ${V1}/accounting-profiles`]: { status: 201, body: profile() },
    });
    renderVat(<ClientAccounting screen={one} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('vat-profile-none'));
    expect(dom.queryByTestId('vat-open-month')).toBeNull();
    click('vat-profile-edit');
    typeIn('vat-profile-vatNumber', 'bg000000000');
    click('vat-profile-save');
    expect(sent.some((c) => c.method === 'POST')).toBe(false);
    await waitFor(() => dom.getByText('Задължителна'));
    dom.getByText('Задължителна').click();
    typeIn('vat-profile-from', '1.1.2020');
    click('vat-profile-save');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'POST')).toBe(true);
    });
    expect(sent.find((c) => c.method === 'POST')?.body).toMatchObject({
      entityId: ENTITY,
      vatRegistrations: [
        { vatNumber: VAT_NUMBER, ground: 'mandatory', from: '2020-01-01', to: null },
      ],
    });
  });

  it('asks for the company when there are several, and lets a reader only read', async () => {
    vatBff(answers());
    const two = clientScreen(company(ENTITY, 'First Ltd'), company(SECOND, 'Second Ltd'));
    renderVat(<ClientAccounting screen={two} entityId={undefined} />, {
      permissions: ['firm.read', 'accounting.read'],
    });
    dom.getByText('First Ltd').click();
    await waitFor(() => dom.getByTestId('vat-month-2026-11'));
    expect(dom.queryByTestId('vat-profile-edit')).toBeNull();
    expect(dom.queryByTestId('vat-open-month')).toBeNull();
  });
});

const firmMonth = (over: Partial<VatFirmMonth> = {}): VatFirmMonth => ({
  period: '2026-11',
  due,
  truncated: false,
  items: [
    {
      entityId: ENTITY,
      clientId: CLIENT,
      entityName: 'Sample Company Ltd',
      vatNumber: VAT_NUMBER,
      periodId: PERIOD,
      status: { key: 'checked', label: 'За преглед', tone: 'info' },
      checkedBy: null,
    },
    {
      entityId: SECOND,
      clientId: CLIENT,
      entityName: null,
      vatNumber: 'BG000000001',
      periodId: null,
      status: null,
      checkedBy: null,
    },
  ],
  ...over,
});

function showFirm(permissions = ACCOUNTANT, onMonth = vi.fn()) {
  renderVat(<VatFirmScreen month="2026-11" onMonth={onMonth} />, { permissions });
  return onMonth;
}

describe('the VAT month of the firm', () => {
  it('lists every registered company with its state in one call, and leads to where the work is', async () => {
    const sent = vatBff({ [`GET ${V1}/vat/months/2026-11`]: { body: firmMonth() } });
    const onMonth = showFirm();
    await waitFor(() => dom.getByTestId(`vat-firm-row-${ENTITY}`));
    expect(sent.filter((c) => c.path.includes('/vat/'))).toHaveLength(1);
    expect(text('vat-firm-no-amounts')).toContain('Сумите');
    expect(text(`vat-firm-row-${SECOND}`)).toContain('Не е отворен');
    click(`vat-firm-row-${ENTITY}`);
    expect(push).toHaveBeenLastCalledWith(`/firm/vat/${PERIOD}`);
    click(`vat-firm-row-${SECOND}`);
    expect(push).toHaveBeenLastCalledWith(`/firm/clients/${CLIENT}/accounting?company=${SECOND}`);
    click('vat-firm-step-none');
    expect(dom.queryByTestId(`vat-firm-row-${ENTITY}`)).toBeNull();
    click('vat-firm-before');
    expect(onMonth).toHaveBeenCalledWith('2026-10');
    expect(dom.queryByTestId('vat-require-approval')).toBeNull();
  });

  it('says when it is empty or shows only part', async () => {
    vatBff({
      [`GET ${V1}/vat/months/2026-11`]: { body: firmMonth({ items: [], truncated: true }) },
    });
    showFirm();
    await waitFor(() => dom.getByTestId('vat-firm-empty'));
    expect(dom.getByTestId('vat-firm-truncated')).toBeTruthy();
  });

  it('lets who manages the firm ask for a second person', async () => {
    const sent = vatBff({
      [`GET ${V1}/vat/months/2026-11`]: { body: firmMonth() },
      [`GET ${V1}/accounting-settings`]: { body: { requireApproval: false, version: 2 } },
      [`PUT ${V1}/accounting-settings`]: { body: { requireApproval: true, version: 3 } },
    });
    showFirm([...ACCOUNTANT, 'firm.manage']);
    await waitFor(() => dom.getByTestId('vat-require-approval'));
    click('vat-require-approval');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'PUT')).toBe(true);
    });
    expect(sent.find((c) => c.method === 'PUT')?.body).toEqual({
      requireApproval: true,
      version: 2,
    });
  });
});
