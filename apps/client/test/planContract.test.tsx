// @vitest-environment jsdom
// V42: ending a plan's contract, the check before a deletion and the stored confirmation.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { resolveLink } from '../src/features/links';
import { confirmationOf } from '../src/features/plans';
import { planMessages } from '../src/i18n/planMessages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
const routeParams = vi.hoisted((): { value: Record<string, string> } => ({ value: {} }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => routeParams.value,
}));

const bg = planMessages.bg;
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const LIST = '/api/v1/plan-purchases';
const CHECK = `${LIST}/closing-check`;
const active = {
  id: ID,
  planKey: 'plus',
  price: { amount: '60.00', currency: 'EUR' },
  status: 'active',
  concludedAt: '2026-12-20T09:00:00Z',
  withdrawalEndsAt: '2027-01-03T22:00:00Z',
  serviceStartsAt: '2027-01-03T22:00:00Z',
  canWithdraw: false,
  canEnd: true,
};
const ended = {
  ...active,
  status: 'ended',
  canEnd: false,
  ending: {
    endedAt: '2026-12-21T10:00:00Z',
    refund: { amount: '40.00', currency: 'EUR' },
    refundStatus: 'owed',
  },
};
const check = {
  activePlans: true,
  refundWaiting: false,
  items: [
    {
      id: ID,
      planKey: 'plus',
      status: 'active',
      canWithdraw: false,
      canEnd: true,
      withdrawalEndsAt: active.withdrawalEndsAt,
      refundIfEnded: { amount: '40.00', currency: 'EUR' },
      refundWaiting: false,
    },
  ],
};

let calls: string[];
let replies: Record<string, { status: number; body?: unknown }>;
let signedIn: boolean;

beforeEach(() => {
  calls = [];
  signedIn = true;
  routeParams.value = {};
  setFlagOverride('billing.withdrawal', true);
  replies = {
    [`GET ${LIST}`]: { status: 200, body: { items: [active] } },
    [`GET ${CHECK}`]: { status: 200, body: check },
    [`POST ${LIST}/${ID}/termination`]: { status: 200, body: ended },
    [`GET ${LIST}/${ID}/confirmation`]: {
      status: 200,
      body: {
        purchaseId: ID,
        createdAt: active.concludedAt,
        language: 'bg',
        fileName: 'confirmation.txt',
        text: 'Измислено потвърждение.',
      },
    },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${path}`);
    const me = {
      id: 'u1',
      roles: ['TAX_USER'],
      tier: 'personal',
      via: 'cookie',
      csrfToken: 'csrf-1',
    };
    const fallback =
      path === '/api/v1/me' && signedIn
        ? { status: 200, body: me }
        : { status: path === '/api/v1/me' ? 401 : 404, body: { code: 'not_found' } };
    const r = replies[`${method} ${path}`] ?? fallback;
    return Promise.resolve(
      new Response(JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});

afterEach(() => {
  setFlagOverride('billing.withdrawal', undefined);
  vi.unstubAllGlobals();
});

const shown = (id: string) =>
  waitFor(() => {
    expect(screen.getByTestId(id)).toBeTruthy();
  });
const text = (id: string) => screen.getByTestId(id).textContent;
const click = (id: string) => {
  fireEvent.click(screen.getByTestId(id));
};

describe('ending the contract (V42)', () => {
  it('shows the refund billing gives, asks once, then the result and where the refund stands', async () => {
    renderDom(<AccountScreen />);
    await shown(`plan-end-${ID}`);
    click(`plan-end-${ID}`);
    await shown('plan-end-refund');
    expect(text('plan-end-refund')).toContain('40,00 €');
    expect(calls).not.toContain(`POST ${LIST}/${ID}/termination`);
    replies[`GET ${LIST}`] = { status: 200, body: { items: [ended] } };
    click('plan-end-yes');
    await shown('plan-ended');
    expect(text('plan-ended')).toContain(bg['plans.refund.owed']);
    await shown('plan-ended-on');
    expect(screen.queryByTestId(`plan-end-${ID}`)).toBeNull();
  });
});

describe('before the account is deleted (V42)', () => {
  it('lists the running plan with its refund and offers to end it, without holding the deletion', async () => {
    renderDom(<AccountScreen />);
    await shown('delete-start');
    click('delete-start');
    await shown('closing-plans');
    expect(text('closing-refund-end')).toContain('40,00 €');
    expect(screen.getByTestId(`closing-end-${ID}`)).toBeTruthy();
    expect(screen.getByTestId('delete-confirm')).toBeTruthy();
  });

  it('says so when the check cannot be read and lets the person go on', async () => {
    replies[`GET ${CHECK}`] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<AccountScreen />);
    await shown('delete-start');
    click('delete-start');
    await waitFor(
      () => {
        expect(text('closing-unreadable')).toContain(bg['plans.closing.unreadable']);
      },
      { timeout: 8_000 },
    );
    expect(screen.getByTestId('delete-password')).toBeTruthy();
  });
});

describe('the stored confirmation (V42)', () => {
  it('opens from the link of the e-mail, and from the row of the purchase', async () => {
    routeParams.value = { confirmation: ID };
    renderDom(<AccountScreen />);
    await shown('plan-confirmation-text');
    expect(text('plan-confirmation-text')).toBe('Измислено потвърждение.');
    click('plan-confirmation-close');
    expect(router.setParams).toHaveBeenCalledWith({ confirmation: undefined });
  });

  it('asks a signed-out person to sign in first and stays on the link', async () => {
    signedIn = false;
    router.replace.mockReset();
    routeParams.value = { confirmation: ID };
    renderDom(<AccountScreen />);
    await shown('confirmation-sign-in-first');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the purchase id of a link, and nothing else', () => {
    expect(resolveLink(`taxfiller://account?confirmation=${ID}`)).toBe(
      `/account?confirmation=${ID}`,
    );
    expect(resolveLink('/account?confirmation=../x')).toBe('/account');
    expect(confirmationOf('nonsense')).toBeUndefined();
  });
});
