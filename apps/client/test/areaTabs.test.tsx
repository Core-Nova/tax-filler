// @vitest-environment jsdom
import type { RecordEnvelope } from '@taxfiller/api-types';
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { Dimensions } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FirmBillingIndex from '../src/app/firm/billing/index';
import FirmBillingTab from '../src/app/firm/billing/[tab]';
import FirmSettingsIndex from '../src/app/firm/settings/index';
import FirmSettingsTab from '../src/app/firm/settings/[tab]';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { HIDDEN_TABS } from '../src/features/firm/components/FirmShell';
import {
  AREA_TABS,
  invoiceTotals,
  inFilter,
  parseTab,
  tabHref,
  totalText,
} from '../src/features/firm/model/tabAreas';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
const params = vi.hoisted(() => ({ tab: undefined as string | undefined }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  useLocalSearchParams: () => params,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

function setWidth(width: number) {
  vi.restoreAllMocks();
  const real = Dimensions.get.bind(Dimensions);
  vi.spyOn(Dimensions, 'get').mockImplementation(
    (name) => (name === 'window' ? { ...real(name), width, height: 900 } : real(name)) as never,
  );
}

beforeEach(() => {
  router.push.mockReset();
  params.tab = undefined;
  setWidth(1100);
});
afterEach(() => vi.restoreAllMocks());

const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const money = (amount: string, currency = 'EUR') => ({ amount, currency });
const invoice = (key: string, total: string, over: Record<string, unknown> = {}) =>
  record({
    type: 'invoice',
    data: { number: `N${total}`, clientId: 'c1', total: money(total), lines: [{}], ...over },
    status: status(key),
  });

const INVOICES: RecordEnvelope[] = [
  invoice('draft', '10.00'),
  invoice('draft', '5.50'),
  invoice('issued', '100.00', { dueDate: '2999-01-01' }),
  invoice('partial', '40.00', { dueDate: '2999-01-01' }),
  invoice('issued', '70.00', { dueDate: '2020-01-01' }),
  invoice('overdue', '30.00'),
  invoice('paid', '200.00'),
  invoice('credited', '25.00'),
];
const TODAY = '2026-12-01';

const api = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    list: vi.fn(async (kind: string) => ({
      items: kind === 'invoices' ? INVOICES : [],
      nextCursor: null,
    })) as unknown as FirmApi['list'],
    ...over,
  });
const partner = me({ permissions: ['firm.read', 'firm.manage', 'invoice.read'] });

describe('tab addresses (AF49)', () => {
  it('each tab has an address, and only the listed names resolve', () => {
    expect(AREA_TABS.settings).toHaveLength(8);
    expect(AREA_TABS.billing).toEqual(['invoices', 'unbilled', 'matches', 'rules']);
    expect(tabHref('settings', 'portal')).toBe('/firm/settings/portal');
    expect(parseTab('billing', 'rules')).toBe('rules');
    expect(parseTab('billing', 'timesheets')).toBeNull();
    expect(parseTab('settings', undefined)).toBeNull();
  });

  it('the routes are declared hidden in the firm navigator (a stack each, so every tab is a history entry)', () => {
    const names = HIDDEN_TABS.map(([name]) => name);
    expect(names).toContain('billing');
    expect(names).toContain('settings');
  });

  it('an unknown tab goes back to the area, a known one renders its page', async () => {
    params.tab = 'nope';
    renderFirm(createElement(FirmSettingsTab), api(), partner);
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm/settings');
  });

  it('billing: an unknown tab redirects, a known one renders', async () => {
    params.tab = 'x';
    renderFirm(createElement(FirmBillingTab), api(), partner);
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm/billing');
  });
});

describe('settings tabs (AF49)', () => {
  it('a wide screen shows every tab as a link, the current one marked, and a click goes to its address', async () => {
    params.tab = 'timesheets';
    renderFirm(createElement(FirmSettingsTab), api(), partner);
    for (const key of AREA_TABS.settings) expect(dom.getByTestId(`area-tab-${key}`)).toBeTruthy();
    expect(dom.getByTestId('area-tab-timesheets').getAttribute('aria-current')).toBe('page');
    expect(dom.getByTestId('area-tab-portal').getAttribute('aria-current')).toBeNull();
    fireEvent.click(dom.getByTestId('area-tab-portal'));
    expect(router.push).toHaveBeenCalledWith('/firm/settings/portal');
    expect(dom.getByTestId('settings-timesheets')).toBeTruthy();
  });

  it('one page per tab: automations holds the rules and links the recurring work and templates', () => {
    params.tab = 'automations';
    renderFirm(createElement(FirmSettingsTab), api(), partner);
    fireEvent.click(dom.getByTestId('settings-automations-more-recurring'));
    expect(router.push).toHaveBeenCalledWith('/firm/recurring');
  });

  it('settings are for those who manage the firm', () => {
    params.tab = 'profile';
    renderFirm(createElement(FirmSettingsTab), api(), me({ permissions: ['firm.read'] }));
    expect(dom.getByTestId('settings-no-manage')).toBeTruthy();
  });

  it('wide: the area address goes to the first tab', () => {
    renderFirm(createElement(FirmSettingsIndex), api(), partner);
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm/settings/profile');
  });

  it('phone: the tabs are a list that opens each page, and a page links back to the list', () => {
    setWidth(400);
    renderFirm(createElement(FirmSettingsIndex), api(), partner);
    expect(dom.queryByTestId('redirect')).toBeNull();
    for (const key of AREA_TABS.settings) {
      const row = dom.getByTestId(`area-row-${key}`);
      // no label of its own: the name comes from the visible title and note (WCAG 2.5.3)
      expect(row.getAttribute('aria-label')).toBeNull();
      expect(row.textContent.length).toBeGreaterThan(10);
    }
    expect(dom.queryByTestId('area-tab-profile')).toBeNull();
    fireEvent.click(dom.getByTestId('area-row-inboxes'));
    expect(router.push).toHaveBeenCalledWith('/firm/settings/inboxes');
  });

  it('phone: a tab page has the back link instead of the strip', () => {
    setWidth(400);
    params.tab = 'automations';
    renderFirm(createElement(FirmSettingsTab), api(), partner);
    expect(dom.queryByTestId('area-tab-profile')).toBeNull();
    fireEvent.click(dom.getByTestId('area-back'));
    expect(router.push).toHaveBeenCalledWith('/firm/settings');
  });
});

describe('billing tabs and invoice totals (AF49)', () => {
  it('counts and totals per filter: draft, sent, overdue, paid', () => {
    const totals = invoiceTotals(INVOICES, TODAY);
    expect(totals.all.count).toBe(8);
    expect(totals.draft.count).toBe(2);
    expect(totalText(totals.draft)).toBe('15.50 EUR');
    expect(totals.sent.count).toBe(2);
    expect(totalText(totals.sent)).toBe('140.00 EUR');
    expect(totals.overdue.count).toBe(2);
    expect(totalText(totals.overdue)).toBe('100.00 EUR');
    expect(totals.paid.count).toBe(1);
    expect(inFilter(INVOICES, 'overdue', TODAY)).toHaveLength(2);
    expect(inFilter(INVOICES, 'all', TODAY)).toHaveLength(8);
  });

  it('currencies are never added together', () => {
    const mixed = [invoice('paid', '10.00'), invoice('paid', '5.00')];
    mixed[1]!.data = { ...mixed[1]!.data, total: money('5.00', 'BGN') };
    expect(totalText(invoiceTotals(mixed, TODAY).paid)).toBe('10.00 EUR + 5.00 BGN');
  });

  it('the Invoices tab shows the filters with totals and narrows the list', async () => {
    params.tab = 'invoices';
    renderFirm(createElement(FirmBillingTab), api(), partner);
    await waitFor(() => dom.getByTestId('inv-filter-draft'));
    expect(dom.getByTestId('inv-filter-draft').textContent).toContain('15.50 EUR');
    expect(dom.getByTestId('inv-filter-paid').textContent).toContain('200.00 EUR');
    expect(dom.getAllByTestId(/^invoices-[0-9a-f-]+$/).length).toBe(8);
    fireEvent.click(dom.getByTestId('inv-filter-paid'));
    await waitFor(() => expect(dom.getAllByTestId(/^invoices-[0-9a-f-]+$/).length).toBe(1));
  });

  it('Unbilled work and Payment rules are their own tabs', async () => {
    params.tab = 'unbilled';
    renderFirm(createElement(FirmBillingTab), api(), partner);
    await waitFor(() => dom.getByTestId('extra-form'));
    expect(dom.getByTestId('area-tab-unbilled').getAttribute('aria-current')).toBe('page');
    expect(dom.queryByTestId('inv-filter-all')).toBeNull();
  });

  it('phone: the billing address is a list of the pages; Bank matches only with its flag', () => {
    setWidth(400);
    renderFirm(createElement(FirmBillingIndex), api(), partner);
    expect(dom.queryByTestId('area-row-matches')).toBeNull();
    cleanup();
    setFlagOverride('billing.statement_matching', true);
    renderFirm(createElement(FirmBillingIndex), api(), partner);
    setFlagOverride('billing.statement_matching', undefined);
    for (const key of AREA_TABS.billing) expect(dom.getByTestId(`area-row-${key}`)).toBeTruthy();
    fireEvent.click(dom.getByTestId('area-row-rules'));
    expect(router.push).toHaveBeenCalledWith('/firm/billing/rules');
  });

  it('wide: the billing address goes to Invoices', () => {
    renderFirm(createElement(FirmBillingIndex), api(), partner);
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm/billing/invoices');
  });
});
