// V40: the Refunds section. Paid-plan refunds waiting to be paid back by hand, one account's plans found by exact email,
// and "Mark as paid" with a payment reference. Made-up ids, amounts and references only; fetch is mocked.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanPurchase } from '../src/features/refunds/model/refund';
import { CSRF, type Handler, type Recorded, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

const SLOW = { timeout: 4000 };
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const OWED = '22222222-2222-4222-8222-222222222222';
const PAID = '44444444-4444-4444-8444-444444444444';

function purchase(extra: Partial<PlanPurchase> = {}): PlanPurchase {
  return {
    id: OWED,
    accountId: ACCOUNT,
    planKey: 'test-plan',
    price: { amount: '30.00', currency: 'EUR' },
    status: 'withdrawn',
    concludedAt: '2026-12-20T10:00:00Z',
    withdrawnAt: '2026-12-21T10:00:00Z',
    refund: { amount: '30.00', currency: 'EUR' },
    refundStatus: 'owed',
    ...extra,
  };
}

let waiting: PlanPurchase[] = [];
let nextCursor: string | null = null;
let ofAccount: PlanPurchase[] = [];
let found: { id: string }[] = [];
let listReply: { status: number; code?: string } = { status: 200 };
let payReply: { status: number; code?: string } = { status: 204 };
let calls: Recorded[] = [];

const refundsApi: Handler = (url, init) => {
  if (url.startsWith('/api/admin/plan-refunds')) {
    if (listReply.status >= 400)
      return { status: listReply.status, body: { code: listReply.code } };
    if (url.includes('cursor=c1')) {
      return {
        status: 200,
        body: { items: [purchase({ id: OTHER, accountId: OTHER })], nextCursor: null },
      };
    }
    return { status: 200, body: { items: waiting, nextCursor } };
  }
  if (url.startsWith('/api/admin/users?email=')) {
    return { status: 200, body: { users: found.map((u) => ({ ...u, email: 'x@example.test' })) } };
  }
  if (url.endsWith('/refund-payment') && init.method === 'POST') {
    if (payReply.status >= 400) return { status: payReply.status, body: { code: payReply.code } };
    waiting = [];
    return { status: 204 };
  }
  if (url.startsWith(`/api/admin/accounts/${ACCOUNT}/plan-purchases`)) {
    return { status: 200, body: { items: ofAccount, nextCursor: null } };
  }
  return undefined;
};

beforeEach(() => {
  waiting = [purchase()];
  nextCursor = null;
  ofAccount = [
    purchase(),
    purchase({
      id: PAID,
      refundStatus: 'paid',
      refundPaidAt: '2026-12-22T09:30:00Z',
      refundReference: 'TRF-2027-0001',
    }),
  ];
  found = [{ id: ACCOUNT }];
  listReply = { status: 200 };
  payReply = { status: 204 };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function open(role = 'ADMIN') {
  calls = mockFetch(signedInAs(role), refundsApi);
  renderApp('/refunds');
  return screen.findByRole('region', { name: 'Waiting to be paid back' }, SLOW);
}

async function startPaying(): Promise<HTMLElement> {
  const list = await open();
  fireEvent.click(await within(list).findByRole('button', { name: 'Mark as paid' }, SLOW));
  return screen.getByRole('dialog', { name: 'Mark refund as paid' });
}

function payments() {
  return calls.filter((call) => call.method === 'POST');
}

describe('waiting refunds', () => {
  it('lists each waiting refund with account id, amount, dates and status in words', async () => {
    const list = await open();
    const row = (await within(list).findAllByTestId('refund-row', {}, SLOW))[0] as HTMLElement;
    expect(within(row).getByText(ACCOUNT)).toBeTruthy();
    expect(within(row).getAllByText('30.00 EUR')).toHaveLength(2);
    expect(within(row).getByText('2026-12-21 10:00 UTC')).toBeTruthy();
    expect(within(row).getByText('Owed')).toBeTruthy();
    expect(calls.some((call) => call.url === '/api/admin/plan-refunds')).toBe(true);
  });

  it('shows a failed refund as one to pay by hand and loads the next page on request', async () => {
    waiting = [purchase({ refundStatus: 'failed' })];
    nextCursor = 'c1';
    const list = await open();
    expect(await within(list).findByText('Failed: pay by hand', {}, SLOW)).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: 'Show more' }));
    expect(await within(list).findByText(OTHER, {}, SLOW)).toBeTruthy();
    expect(calls.some((call) => call.url === '/api/admin/plan-refunds?cursor=c1')).toBe(true);
  });

  it('says so when nothing waits, and in plain words when the flag is off', async () => {
    waiting = [];
    let list = await open();
    expect(
      await within(list).findByText('No refund is waiting to be paid back.', {}, SLOW),
    ).toBeTruthy();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    listReply = { status: 404, code: 'not_found' };
    list = await open();
    expect((await within(list).findByRole('alert', {}, SLOW)).textContent).toContain(
      'Paid plans are switched off',
    );
  });
});

describe('one account by email', () => {
  it('finds the account by exact email, keeps the address out of the URL and shows its plans', async () => {
    await open();
    const lookup = screen.getByRole('region', { name: "One account's paid plans" });
    fireEvent.change(within(lookup).getByLabelText('Email address'), {
      target: { value: 'ana@example.test' },
    });
    fireEvent.click(within(lookup).getByRole('button', { name: 'Find' }));
    const plans = await screen.findByRole(
      'region',
      { name: `Paid plans of account ${ACCOUNT}` },
      SLOW,
    );
    expect(await within(plans).findByText('Paid', {}, SLOW)).toBeTruthy();
    expect(within(plans).getByText('TRF-2027-0001')).toBeTruthy();
    expect(within(plans).getAllByRole('button', { name: 'Mark as paid' })).toHaveLength(1);
    expect(calls.some((call) => call.url === '/api/admin/users?email=ana%40example.test')).toBe(
      true,
    );
    expect(
      calls.every((call) => !call.url.includes('ana') || call.url.startsWith('/api/admin/users?')),
    ).toBe(true);
    expect(window.location.href).not.toContain('ana');
    expect(screen.queryByText('x@example.test')).toBeNull();
  });

  it('says so when no account has that exact address', async () => {
    found = [];
    await open();
    const lookup = screen.getByRole('region', { name: "One account's paid plans" });
    fireEvent.change(within(lookup).getByLabelText('Email address'), {
      target: { value: 'nobody@example.test' },
    });
    fireEvent.click(within(lookup).getByRole('button', { name: 'Find' }));
    await waitFor(() => {
      expect(within(lookup).getByRole('status').textContent).toBe(
        'No account with this email address.',
      );
    });
  });
});

describe('mark as paid', () => {
  it('asks for the reference, posts it with the CSRF token, then reloads the list', async () => {
    const dialog = await startPaying();
    expect(within(dialog).getByText('30.00 EUR')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Payment reference'), {
      target: { value: ' TRF-2027-0001 ' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    const sent = payments();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(
      `/api/admin/accounts/${ACCOUNT}/plan-purchases/${OWED}/refund-payment`,
    );
    expect(sent[0]?.body).toEqual({ reference: 'TRF-2027-0001' });
    expect(sent[0]?.headers['x-csrf-token']).toBe(CSRF);
    expect(await screen.findByText('No refund is waiting to be paid back.', {}, SLOW)).toBeTruthy();
    expect(screen.getAllByRole('status')[0]?.textContent).toBe(
      `Refund of purchase ${OWED} recorded as paid.`,
    );
  });

  it.each([
    ['', 'Enter the payment reference'],
    ['has spaces', 'No spaces.'],
    ['-dash-first', 'starting with a letter or digit'],
    ['x'.repeat(65), 'at most 64 characters'],
  ])('refuses the reference %j without calling the BFF', async (value, text) => {
    const dialog = await startPaying();
    fireEvent.change(within(dialog).getByLabelText('Payment reference'), { target: { value } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect(
      within(dialog).getByText(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
    ).toBeTruthy();
    expect(payments()).toEqual([]);
  });

  it.each([
    [409, 'no_refund_owed', 'Nothing is owed on this purchase'],
    [404, 'not_found', 'not found for this account, or paid plans are switched off'],
    [400, 'validation_failed', 'The payment reference is not valid'],
    [502, 'upstream_unavailable', 'The billing service is not reachable'],
  ])('shows %s %s in plain words and keeps the dialog open', async (status, code, text) => {
    payReply = { status, code };
    const dialog = await startPaying();
    fireEvent.change(within(dialog).getByLabelText('Payment reference'), {
      target: { value: 'TRF-1' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect((await within(dialog).findByRole('alert', {}, SLOW)).textContent).toContain(text);
    expect(screen.getByRole('dialog', { name: 'Mark refund as paid' })).toBeTruthy();
  });

  it('cancels without a call', async () => {
    const dialog = await startPaying();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(payments()).toEqual([]);
  });
});

describe('access', () => {
  it.each(['SUPPORT', 'ANALYST'])(
    'gives %s no Refunds link and no page, and calls nothing',
    async (role) => {
      calls = mockFetch(signedInAs(role), refundsApi);
      renderApp('/refunds');
      await screen.findByRole('navigation', { name: 'Sections' }, SLOW);
      expect(screen.queryByRole('link', { name: 'Refunds' })).toBeNull();
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Not available' }, SLOW),
      ).toBeTruthy();
      expect(calls.some((call) => call.url.includes('plan-'))).toBe(false);
    },
  );

  it('gives ADMIN the Refunds link', async () => {
    await open('ADMIN');
    expect(screen.getByRole('link', { name: 'Refunds' })).toBeTruthy();
  });
});
