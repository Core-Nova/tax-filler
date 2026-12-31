// @vitest-environment jsdom
import type { FirmClientRail } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FirmClient from '../src/app/firm/clients/[id]/index';
import FirmClientTab from '../src/app/firm/clients/[id]/[tab]';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import {
  CLIENT_TABS,
  TAB_SECTIONS,
  clientHref,
  clientTabHref,
  parseClientTab,
  parseCompany,
  tabLinks,
  tabSections,
  tabsFor,
  workCount,
} from '../src/features/firm/model/clientTabs';
import { OVERVIEW_SECTIONS } from '../src/features/firm/model/overview';
import { firmTables } from '../src/i18n/firmTables';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
const params = vi.hoisted(() => ({
  id: 'c1',
  tab: undefined as string | undefined,
  company: undefined as string | undefined,
}));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  usePathname: () => '/firm/clients/c1',
  useLocalSearchParams: () => params,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const CLIENT = 'c1';
const ok = <T,>(value: T) => vi.fn((..._a: unknown[]) => Promise.resolve(value));
const byName = (a: string, b: string) => a.localeCompare(b);
const click = (id: string) => fireEvent.click(dom.getByTestId(id));

/** react-native-web reads the width of the document element (jsdom has none: 0, a phone). */
function setWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

const rail: FirmClientRail = {
  clientId: CLIENT,
  status: 'client',
  since: 2024,
  leadId: 'm-lead-0001',
  backupId: null,
  aml: { status: 'approved', statusLabel: 'Approved' },
  risk: 'low',
  fee: { amount: '120.50', currency: 'EUR' },
  owed: { amount: '0.00', currency: 'EUR', invoices: 0, overdue: false },
  next: [],
};
const data = screen([
  { key: 'group', items: [record({ id: CLIENT, data: { name: 'Sample Group' } })] },
  { key: 'entities', items: [record({ id: 'e1', data: { name: 'Alfa Ltd' } })] },
  {
    key: 'jobs',
    items: [
      record({ id: 'j1', data: { title: 'Annual return', entityId: 'e1' } }),
      record({ id: 'j2', data: { title: 'Payroll', entityId: 'e2' } }),
    ],
  },
  { key: 'requests', items: [record({ id: 'r1', data: { title: 'Bank statements' } })] },
  { key: 'invoices', items: [record({ id: 'i1', data: { number: 'N1' } })] },
]);
const api = () =>
  fakeApi({
    clientOverview: ok(data),
    clientRail: ok(rail) as unknown as FirmApi['clientRail'],
    list: ok({ items: [], nextCursor: null }),
  });
const full = me({ permissions: undefined as unknown as string[] });

beforeEach(() => {
  router.push.mockReset();
  params.tab = undefined;
  params.company = undefined;
  setWidth(1280);
});
afterEach(() => {
  setWidth(0);
});

describe('client tab model', () => {
  it('has the tabs of the design and Accounting, each with an address, and only those names resolve', () => {
    expect(CLIENT_TABS).toEqual([
      'overview',
      'work',
      'documents',
      'messages',
      'accounting',
      'compliance',
      'billing',
    ]);
    expect(parseClientTab('compliance')).toBe('compliance');
    expect(parseClientTab('settings')).toBeNull();
    expect(parseClientTab(undefined)).toBeNull();
    expect(clientHref('c1')).toBe('/firm/clients/c1');
    expect(clientTabHref('c1', 'work')).toBe('/firm/clients/c1/work');
    expect(clientTabHref('c1', 'billing', 'e1')).toBe('/firm/clients/c1/billing?company=e1');
  });

  it('accepts only an id as the company of an address', () => {
    expect(parseCompany('e-1_A')).toBe('e-1_A');
    expect(parseCompany('../x')).toBe('');
    expect(parseCompany(['e1'])).toBe('');
    expect(parseCompany(undefined)).toBe('');
  });

  it('puts every list of the client screen on exactly one tab', () => {
    const placed = Object.values(TAB_SECTIONS).flat();
    expect([...placed].sort(byName)).toEqual(['group', ...OVERVIEW_SECTIONS].sort(byName));
    expect(tabSections(data, 'work').map((s) => s.key)).toEqual(['jobs', 'requests']);
    expect(tabSections(data, 'billing').map((s) => s.key)).toEqual(['invoices']);
    expect(tabSections(data, 'compliance')).toEqual([]);
  });

  it('counts the jobs on Work for the chosen company, and none when the list failed', () => {
    expect(workCount(data)).toBe(2);
    expect(workCount(data, 'e1')).toBe(1);
    expect(workCount(screen([{ key: 'jobs', items: [] }], ['jobs']))).toBe(0);
  });

  it('links each tab to the firm-wide screens the member may open; documents open on the client', () => {
    expect(tabLinks(full, 'c1', 'documents', 'e1')).toEqual([
      {
        key: 'documents',
        label: 'firm.client.link.documents',
        href: '/firm/documents?client=c1&entity=e1',
      },
    ]);
    expect(tabLinks(full, 'c1', 'compliance').map((l) => l.key)).toEqual(['aml', 'nra']);
    const clerk = me({ permissions: ['firm.read', 'job.read'] });
    expect(tabLinks(clerk, 'c1', 'compliance').map((l) => l.key)).toEqual(['nra']);
    expect(tabLinks(clerk, 'c1', 'messages')).toEqual([]);
    expect(tabLinks(clerk, 'c1', 'billing').map((l) => l.key)).toEqual(['engagements']);
    expect(tabLinks(full, 'c1', 'overview')).toEqual([]);
  });

  it('has text for every tab, note and link in both languages', () => {
    const keys = [
      'firm.client.tab.nav',
      'firm.client.tab.back',
      'firm.client.tab.withCount',
      'firm.client.messages.none',
      ...CLIENT_TABS.flatMap((t) => [`firm.client.tab.${t}`, `firm.client.tab.${t}.note`]),
      ...CLIENT_TABS.flatMap((t) => tabLinks(full, 'c1', t).map((l) => l.label)),
    ];
    const missing = keys.filter((k) => !(k in firmTables.bg) || !(k in firmTables.en));
    expect(missing).toEqual([]);
    expect(Object.keys(firmTables.bg).filter((k) => k.startsWith('firm.client.tab.'))).toEqual(
      Object.keys(firmTables.en).filter((k) => k.startsWith('firm.client.tab.')),
    );
  });
});

describe('client tab routes', () => {
  it('an unknown tab goes back to the client page', () => {
    params.tab = 'nope';
    renderFirm(createElement(FirmClientTab), api(), full);
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm/clients/c1');
  });

  it('a wide screen shows every tab as a link, the current one marked, and the rail beside', async () => {
    params.tab = 'work';
    renderFirm(createElement(FirmClientTab), api(), full);
    await waitFor(() => dom.getByTestId('row-j1'));
    for (const key of tabsFor(full)) expect(dom.getByTestId(`client-tab-${key}`)).toBeTruthy();
    expect(dom.queryByTestId('client-tab-accounting')).toBeNull();
    expect(dom.getByTestId('client-tab-work').getAttribute('aria-current')).toBe('page');
    expect(dom.getByTestId('client-tab-overview').getAttribute('aria-current')).toBeNull();
    expect(dom.getByTestId('client-tab-work').textContent).toMatch(/\(2( бр\.)?\)/);
    expect(dom.getByTestId('row-r1')).toBeTruthy();
    expect(dom.queryByTestId('row-i1')).toBeNull();
    await waitFor(() => dom.getByTestId('rail-side'));
    click('client-tab-compliance');
    expect(router.push).toHaveBeenCalledWith('/firm/clients/c1/compliance');
  });

  it('keeps the company of the address on the page and in the tab links', async () => {
    params.tab = 'work';
    params.company = 'e1';
    renderFirm(createElement(FirmClientTab), api(), full);
    await waitFor(() => dom.getByTestId('row-j1'));
    expect(dom.queryByTestId('row-j2')).toBeNull();
    click('client-tab-billing');
    expect(router.push).toHaveBeenCalledWith('/firm/clients/c1/billing?company=e1');
  });

  it('the client address shows the overview on a wide screen', async () => {
    renderFirm(createElement(FirmClient), api(), full);
    await waitFor(() => {
      expect(dom.getAllByText('Sample Group').length).toBeGreaterThan(0);
    });
    expect(dom.getByTestId('client-tab-overview').getAttribute('aria-current')).toBe('page');
    expect(dom.queryByTestId('row-j1')).toBeNull();
  });

  it('Engagement and billing lists the invoices and links to all invoices', async () => {
    params.tab = 'billing';
    renderFirm(createElement(FirmClientTab), api(), full);
    await waitFor(() => dom.getByTestId('row-i1'));
    click('client-link-billing');
    expect(router.push).toHaveBeenCalledWith('/firm/billing');
  });

  it('Messages says so when the member may not read the mail', async () => {
    params.tab = 'messages';
    renderFirm(createElement(FirmClientTab), api(), me({ permissions: ['firm.read'] }));
    await waitFor(() => dom.getByTestId('client-messages-none'));
    expect(dom.queryByTestId('client-link-inbox')).toBeNull();
  });
});

describe('client tabs on a phone', () => {
  beforeEach(() => {
    setWidth(390);
  });

  it('the client address is the summary and a list of pages, each opening its tab', async () => {
    renderFirm(createElement(FirmClient), api(), full);
    await waitFor(() => dom.getByTestId('client-page-list'));
    expect(dom.queryByTestId('client-tabs')).toBeNull();
    expect(dom.getByTestId('rail-card')).toBeTruthy();
    for (const key of tabsFor(full)) expect(dom.getByTestId(`client-row-${key}`)).toBeTruthy();
    expect(dom.queryByTestId('client-row-accounting')).toBeNull();
    click('client-row-compliance');
    expect(router.push).toHaveBeenCalledWith('/firm/clients/c1/compliance');
  });

  it('a tab page has its own title and a way back to the client', async () => {
    params.tab = 'work';
    renderFirm(createElement(FirmClientTab), api(), full);
    await waitFor(() => dom.getByTestId('row-j1'));
    expect(dom.getByTestId('firm-title').textContent).toMatch(/^(Work|Работа)$/);
    expect(dom.queryByTestId('client-tabs')).toBeNull();
    click('client-tab-back');
    expect(router.push).toHaveBeenCalledWith('/firm/clients/c1');
  });
});
