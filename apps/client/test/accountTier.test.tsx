// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import {
  type AccountTier,
  showsDowngrade,
  showsUpgrade,
  tierLineKey,
} from '../src/features/account/model/tier';
import {
  canEdit,
  profileStatusKey,
} from '../src/features/accountantProfile/model/accountantProfile';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { accountantProfileMessages } from '../src/i18n/accountantProfileMessages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  csrf: string | null;
}

const TIER = '/api/v1/me/tier';
const request = (status: string, decisionReason: string | null = null) => ({
  status,
  displayName: 'Sample Name',
  registrationNumber: null,
  submittedAt: '2026-12-14T09:00:00Z',
  decidedAt: null,
  decisionReason,
});
const personal: AccountTier = {
  tier: 'personal',
  request: null,
  canDowngrade: false,
  downgradeBlockedBy: null,
};
const accountant: AccountTier = {
  tier: 'accountant',
  request: request('verified') as never,
  canDowngrade: true,
  downgradeBlockedBy: null,
};

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  router.push.mockClear();
  setFlagOverride('accountant.network', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'csrf-1' },
    },
    [`GET ${TIER}`]: { status: 200, body: personal },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ method, path, csrf: headers['x-csrf-token'] ?? null });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => {
  setFlagOverride('accountant.network', undefined);
  vi.unstubAllGlobals();
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const open = async () => {
  renderDom(<AccountScreen />);
  await waitFor(() => expect(screen.getByTestId('tier-line')).toBeTruthy());
};
const bg = accountantProfileMessages.bg;

/** The tier texts of one language (AC02). */
function tierKeys(lang: 'bg' | 'en') {
  return Object.keys(accountantProfileMessages[lang]).filter(
    (k) => k.startsWith('account.tier.') || k.includes('downgrade'),
  );
}

describe('Account type on the account screen', () => {
  it('shows a personal account with the way to become an accountant', async () => {
    await open();
    expect(text('tier-line')).toBe(bg['account.tier.personal']);
    expect(screen.queryByTestId('tier-downgrade')).toBeNull();
    fireEvent.click(screen.getByTestId('open-accountant-profile'));
    expect(router.push).toHaveBeenCalledWith('/account/accountant');
  });

  it('hides the upgrade entry while the flag is off', async () => {
    setFlagOverride('accountant.network', false);
    await open();
    expect(screen.queryByTestId('open-accountant-profile')).toBeNull();
  });

  it('lets an accountant go back to personal after a confirmation, with the CSRF token', async () => {
    replies[`GET ${TIER}`] = { status: 200, body: accountant };
    replies[`POST ${TIER}/downgrade`] = {
      status: 200,
      body: { ...personal, request: request('suspended', 'downgraded_by_user') },
    };
    await open();
    expect(text('tier-line')).toBe(bg['account.tier.accountant']);
    expect(screen.queryByTestId('open-accountant-profile')).toBeNull();
    fireEvent.click(screen.getByTestId('tier-downgrade'));
    fireEvent.click(screen.getByTestId('tier-downgrade-cancel'));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByTestId('tier-downgrade'));
    fireEvent.click(screen.getByTestId('tier-downgrade-yes'));
    await waitFor(() => expect(screen.getByTestId('tier-done')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST' && c.path === `${TIER}/downgrade`);
    expect(post?.csrf).toBe('csrf-1');
    expect(text('tier-line')).toBe(bg['account.tier.personal']);
    // a self downgrade may be followed by a new request
    expect(screen.getByTestId('open-accountant-profile')).toBeTruthy();
  });

  it('says why a downgrade is refused', async () => {
    replies[`GET ${TIER}`] = { status: 200, body: accountant };
    replies[`POST ${TIER}/downgrade`] = {
      status: 409,
      body: { code: 'downgrade_blocked_active_grants' },
    };
    await open();
    fireEvent.click(screen.getByTestId('tier-downgrade'));
    fireEvent.click(screen.getByTestId('tier-downgrade-yes'));
    await waitFor(() => expect(screen.getByTestId('tier-error')).toBeTruthy());
    expect(text('tier-error')).toBe(bg['error.downgrade_blocked_active_grants']);
    expect(text('tier-line')).toBe(bg['account.tier.accountant']);
  });

  it('offers a retry when the tier cannot be loaded', async () => {
    replies[`GET ${TIER}`] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('tier-load-error')).toBeTruthy());
    replies[`GET ${TIER}`] = { status: 200, body: personal };
    fireEvent.click(screen.getByTestId('tier-retry'));
    await waitFor(() => expect(screen.getByTestId('tier-line')).toBeTruthy());
  });
});

describe('tier model and text', () => {
  it('names a pending request, and shows the entries by tier and request', () => {
    expect(tierLineKey({ ...personal, request: request('pending') as never })).toBe(
      'account.tier.pending',
    );
    expect(tierLineKey(accountant)).toBe('account.tier.accountant');
    expect(showsUpgrade(personal)).toBe(true);
    // a staff suspension is locked: no upgrade entry
    expect(
      showsUpgrade({ ...personal, request: request('suspended', 'misconduct') as never }),
    ).toBe(false);
    expect(showsUpgrade(accountant)).toBe(false);
    expect(showsDowngrade(accountant)).toBe(true);
    expect(showsDowngrade(personal)).toBe(false);
  });

  it('lets a self-downgraded request be sent again and reads it as such', () => {
    const own = request('suspended', 'downgraded_by_user') as never;
    expect(canEdit(own)).toBe(true);
    expect(profileStatusKey(own)).toBe('accountant.profile.status.downgraded');
    expect(profileStatusKey(request('suspended', 'misconduct') as never)).toBe(
      'accountant.profile.status.suspended',
    );
  });

  it('has every tier text in both languages', () => {
    expect(tierKeys('en').sort()).toEqual(tierKeys('bg').sort());
    expect(tierKeys('bg').length).toBeGreaterThan(10);
  });
});
