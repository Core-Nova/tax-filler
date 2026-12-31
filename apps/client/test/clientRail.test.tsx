// @vitest-environment jsdom
import type { FirmClientRail } from '@taxfiller/api-types';
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ClientOverviewScreen } from '../src/features/firm/components/ClientOverviewScreen';
import {
  HEADER_BUTTON_LIMIT,
  headerButtons,
  moneyText,
  railActions,
} from '../src/features/firm/model/rail';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  usePathname: () => '/firm/clients/c1',
  useLocalSearchParams: () => ({}),
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const CLIENT = 'c1';
const ok = <T,>(value: T) => vi.fn(async (..._a: unknown[]) => value);
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';

const rail: FirmClientRail = {
  clientId: CLIENT,
  status: 'client',
  since: 2024,
  leadId: 'm-lead-0001',
  backupId: null,
  aml: { status: 'approved', statusLabel: 'Approved' },
  risk: 'high',
  fee: { amount: '120.50', currency: 'EUR' },
  owed: { amount: '159.75', currency: 'EUR', invoices: 2, overdue: true },
  next: [
    { id: 'j1', title: 'VAT return', due: '2026-12-10', state: 'in_progress' },
    { id: 'j2', title: 'Payroll', state: 'waiting' },
  ],
};
const overview = screen([
  { key: 'group', items: [record({ id: CLIENT, data: { name: 'Group' } })] },
]);
const api = (railAnswer: unknown, over: Partial<FirmApi> = {}) =>
  fakeApi({
    clientOverview: ok(overview),
    list: ok({ items: [], nextCursor: null }),
    clientRail: railAnswer as FirmApi['clientRail'],
    ...over,
  });
const full = me({ permissions: undefined as unknown as string[] });

/** react-native-web reads the width of the document element (jsdom has none: 0, a phone). */
function setWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  router.push.mockReset();
  setWidth(1280);
});
afterEach(() => {
  setWidth(0);
});

/** Whether the client rail offers Upload to a member holding these permissions. */
function offersUpload(perms: string[]): boolean {
  return railActions(me({ permissions: perms }), CLIENT, 'client').some((a) => a.key === 'upload');
}

describe('rail model (AF50)', () => {
  const member = me({ permissions: ['firm.read', 'client.read'] });
  it('offers every quick action to a member who may, in order, none for a former client', () => {
    const all = railActions(full, CLIENT, 'client').map((a) => a.key);
    expect(all).toEqual(['mail', 'meet', 'task', 'upload', 'time', 'invoice', 'person']);
    expect(railActions(full, CLIENT, 'former')).toEqual([]);
  });
  it('hides what the permissions do not allow and names the client in the address', () => {
    const keys = railActions(member, CLIENT, 'client');
    expect(keys.map((a) => a.key)).toEqual(['mail']);
    expect(keys[0]?.href).toBe('/firm/inbox?client=c1');
    expect(railActions(full, CLIENT, 'client').find((a) => a.key === 'person')?.href).toBeNull();
  });
  it('offers Upload per firm role: those with job.write, not reception, and not document.upload alone', () => {
    const base = ['firm.read', 'client.read'];
    // partner, accountant and assistant hold job.write in contracts/permissions/catalogue.yaml; reception does not
    expect(offersUpload([...base, 'job.read', 'job.write'])).toBe(true);
    expect(offersUpload([...base, 'job.read'])).toBe(false);
    expect(offersUpload([...base, 'document.upload'])).toBe(false);
  });
  it('keeps the header to three buttons and one primary', () => {
    for (const status of ['client', 'former', undefined]) {
      const buttons = headerButtons(CLIENT, status);
      expect(buttons.length).toBeLessThanOrEqual(HEADER_BUTTON_LIMIT);
      expect(buttons.filter((b) => b.primary).length).toBeLessThanOrEqual(1);
    }
    expect(headerButtons(CLIENT, 'former').map((b) => b.key)).toEqual(['message']);
  });
  it('writes money with its currency', () => {
    expect(moneyText({ amount: '1.00', currency: 'BGN' })).toBe('1.00 BGN');
  });
});

const companies = [
  { id: 'e1', name: 'Alfa Ltd', kind: 'company' },
  { id: 'e2', name: 'Ivan', kind: 'person' },
] as const;
const entityScreen = screen([
  { key: 'group', items: [record({ id: CLIENT, data: { name: 'Group' } })] },
  {
    key: 'entities',
    items: companies.map((c) => record({ id: c.id, data: { name: c.name } })),
  },
]);

const withCompanies = { ...rail, companies: [...companies] };
const open = () =>
  renderFirm(
    <ClientOverviewScreen id={CLIENT} />,
    api(ok(withCompanies), { clientOverview: ok(entityScreen) }),
    full,
  );
const style = (id: string) => dom.getByTestId(id).getAttribute('style');

describe('company switcher on the rail (AF50)', () => {
  it('shows the companies of a group with several, named for assistive technology', async () => {
    open();
    await waitFor(() => dom.getByTestId('rail-companies'));
    expect(dom.getByTestId('rail-companies').getAttribute('aria-label')).toMatch(
      /Switch company|Смяна на фирмата/,
    );
    expect(dom.getByTestId('rail-company-e1').getAttribute('aria-label')).toMatch(
      /^(Alfa Ltd, company|Избор: Alfa Ltd, дружество)$/,
    );
    expect(dom.getByTestId('rail-company-e2').getAttribute('aria-label')).toMatch(
      /^(Ivan, person|Избор: Ivan, лице)$/,
    );
    expect(dom.queryByTestId('entity-filter-e1')).toBeNull();
  });

  it('switches the page to the chosen company on the same page, and back to all', async () => {
    open();
    await waitFor(() => dom.getByTestId('rail-company-e2'));
    const allOn = style('rail-company-none');
    const ivanOff = style('rail-company-e2');
    expect(allOn).not.toBe(ivanOff);
    click('rail-company-e2');
    await waitFor(() => {
      expect(style('rail-company-e2')).toBe(allOn);
    });
    expect(style('rail-company-none')).toBe(ivanOff);
    expect(router.push).not.toHaveBeenCalled();
    // the web gets aria-selected on a tab (react-native-web outputs none from accessibilityState)
    expect(dom.getByTestId('rail-company-e2').getAttribute('role')).toBe('tab');
    expect(dom.getByTestId('rail-company-e2').getAttribute('aria-selected')).toBe('true');
    expect(dom.getByTestId('rail-company-none').getAttribute('aria-selected')).toBe('false');
    click('rail-company-none');
    await waitFor(() => {
      expect(style('rail-company-none')).toBe(allOn);
    });
  });

  it('is hidden when the group has one company or the rail names none', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok(rail)), full);
    await waitFor(() => dom.getByTestId('rail-side'));
    expect(dom.queryByTestId('rail-companies')).toBeNull();
  });

  it('sits in the summary card on a phone', async () => {
    setWidth(0);
    open();
    await waitFor(() => dom.getByTestId('rail-card'));
    expect(dom.getByTestId('rail-card').contains(dom.getByTestId('rail-companies'))).toBe(true);
  });
});

describe('heading of a client page', () => {
  it('is the name of the client, on a wide screen and on a phone', async () => {
    open();
    await waitFor(() => {
      expect(text('firm-title')).toBe('Group');
    });
    cleanup();
    setWidth(0);
    open();
    await waitFor(() => {
      expect(text('firm-title')).toBe('Group');
    });
  });

  it("is the name of the tab on a phone's tab page", async () => {
    setWidth(0);
    renderFirm(
      <ClientOverviewScreen id={CLIENT} tab="work" />,
      api(ok(withCompanies), { clientOverview: ok(entityScreen) }),
      full,
    );
    await waitFor(() => {
      expect(text('firm-title')).toMatch(/^(Work|Работа)$/);
    });
  });
});

describe('client rail on a wide page (AF50)', () => {
  it('shows the facts, the next work and the quick actions beside the content', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok(rail)), full);
    await waitFor(() => dom.getByTestId('rail-side'));
    expect(dom.queryByTestId('rail-card')).toBeNull();
    expect(text('rail-fee')).toContain('120.50 EUR');
    expect(text('rail-owed')).toContain('159.75 EUR');
    expect(text('rail-owed')).toMatch(/overdue|просрочено/);
    expect(text('rail-risk')).toMatch(/High|Висок/);
    expect(text('rail-backup')).toContain('—');
    expect(dom.getByTestId('rail-next-j1')).toBeTruthy();
    expect(dom.getByTestId('rail-next-j2')).toBeTruthy();
    expect(dom.getAllByTestId(/^rail-action-/).length).toBe(7);
  });

  it('sends a quick action to its screen with the client named', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok(rail)), full);
    await waitFor(() => dom.getByTestId('rail-action-upload'));
    click('rail-action-upload');
    expect(router.push).toHaveBeenCalledWith('/firm/documents?client=c1');
    click('rail-action-invoice');
    expect(router.push).toHaveBeenLastCalledWith('/firm/billing?client=c1');
  });

  it('keeps at most three buttons in the header, one of them primary', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok(rail)), full);
    await waitFor(() => dom.getByTestId('client-header-buttons'));
    const buttons = dom.getByTestId('client-header-buttons').querySelectorAll('[role="button"]');
    expect(buttons.length).toBeLessThanOrEqual(3);
    expect(
      dom.getByTestId('client-header-buttons').querySelectorAll('[data-variant="primary"]').length,
    ).toBe(1);
  });

  it('a former client has no quick actions', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok({ ...rail, status: 'former' })), full);
    await waitFor(() => dom.getByTestId('rail-quick'));
    expect(dom.queryAllByTestId(/^rail-action-/).length).toBe(0);
  });

  it('marks a part that did not load once, with try again, and still shows the rest', async () => {
    const rest = { ...rail, fee: undefined };
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ...rest, partial: ['fee'] })
      .mockResolvedValue(rail);
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(read), full);
    await waitFor(() => dom.getByTestId('partial-rail'));
    expect(text('rail-fee')).toContain('—');
    expect(text('rail-owed')).toContain('159.75');
    click('partial-retry-rail');
    await waitFor(() => {
      expect(text('rail-fee')).toContain('120.50');
    });
    expect(dom.queryByTestId('partial-rail')).toBeNull();
  });

  it('a rail that fails altogether leaves the page working', async () => {
    renderFirm(
      <ClientOverviewScreen id={CLIENT} />,
      api(vi.fn(async () => Promise.reject(new Error('down')))),
      full,
    );
    await waitFor(() => dom.getByTestId('rail-failed'));
    expect(dom.getByTestId('client-sections')).toBeTruthy();
  });
});

describe('client rail on a phone (AF50)', () => {
  beforeEach(() => {
    setWidth(390);
  });

  it('becomes a summary card above the content, with the actions behind one button', async () => {
    renderFirm(<ClientOverviewScreen id={CLIENT} />, api(ok(rail)), full);
    await waitFor(() => dom.getByTestId('rail-card'));
    expect(dom.queryByTestId('rail-side')).toBeNull();
    expect(text('rail-lead')).toBeTruthy();
    expect(dom.queryByTestId('rail-actions')).toBeNull();
    click('rail-actions-toggle');
    expect(dom.getAllByTestId(/^rail-action-/).length).toBe(7);
    click('rail-action-time');
    expect(router.push).toHaveBeenCalledWith('/firm/time?client=c1');
    const card = dom.getByTestId('rail-card');
    const pages = dom.getByTestId('client-page-list');
    expect(card.compareDocumentPosition(pages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
