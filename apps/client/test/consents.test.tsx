// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SignUp from '../src/app/sign-up';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { ConsentGate } from '../src/features/account/components/ConsentGate';
import { UpdatedTermsScreen } from '../src/features/account/components/UpdatedTermsScreen';
import {
  consentAcceptanceRequired,
  gateExempt,
  setConsentAcceptanceRequired,
} from '../src/features/account/model/consentGate';
import {
  type ConsentPurpose,
  canGive,
  canWithdraw,
  changesText,
  legalPath,
  mayKeepOldTerms,
  pendingAcceptance,
  purposeName,
} from '../src/features/account/model/consents';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
  usePathname: () => nav.path,
  useRootNavigationState: () => ({ key: 'root' }),
  useNavigation: () => router,
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  body: unknown;
  csrf: string | null;
}

const URL_ = '/api/v1/account/consents';
const WHEN = '2026-12-01T09:00:00Z';

const purpose = (over: Partial<ConsentPurpose>): ConsentPurpose => ({
  purpose: 'terms',
  currentVersion: '2026-12',
  required: true,
  withdrawable: false,
  status: 'given',
  version: '2026-12',
  decidedAt: WHEN,
  channel: 'web',
  requiresAcceptance: false,
  document: 'terms',
  effectiveDate: null,
  material: true,
  changes: {},
  appliesOn: null,
  ...over,
});

const overview = (purposes: ConsentPurpose[]) => ({
  requiresAcceptance: purposes.some((p) => p.requiresAcceptance),
  purposes,
  history: [],
});

const CURRENT = overview([
  purpose({ purpose: 'privacy', version: 'draft', currentVersion: 'draft' }),
  purpose({}),
]);
const OUTDATED = overview([
  purpose({ purpose: 'privacy', version: 'draft', currentVersion: 'draft' }),
  purpose({ version: '2026-01', requiresAcceptance: true }),
]);
const MATERIAL = overview([
  purpose({ purpose: 'privacy', version: 'draft', currentVersion: 'draft', document: 'privacy' }),
  purpose({
    version: '2026-01',
    requiresAcceptance: true,
    effectiveDate: '2027-03-01',
    changes: { bg: 'Нов раздел за плащанията.', en: 'A new section on payments.' },
  }),
]);

let calls: Call[];
let replies: Record<string, Reply | Reply[]>;

const next = (key: string): Reply => {
  const r = replies[key];
  if (Array.isArray(r)) return r.length > 1 ? r.shift()! : r[0]!;
  return r ?? { status: 404, body: { code: 'not_found' } };
};

beforeEach(() => {
  calls = [];
  nav.path = '/';
  router.replace.mockClear();
  router.push.mockClear();
  setConsentAcceptanceRequired(false);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
    [`GET ${URL_}`]: { status: 200, body: CURRENT },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body, csrf: headers['x-csrf-token'] ?? null });
    const r = next(`${method} ${path}`);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => setFlagOverride('account.consent_gate', undefined));
afterEach(() => {
  setFlagOverride('support.help_center', undefined);
});

const posts = () => calls.filter((c) => c.method === 'POST' && c.path === URL_);

describe('consent model', () => {
  it('names the known purposes, finds what must be accepted and what can be withdrawn or given', () => {
    expect(purposeName('terms')).toBe('consents.purpose.terms');
    expect(purposeName('something_else')).toBeNull();
    expect(pendingAcceptance(OUTDATED).map((p) => p.purpose)).toEqual(['terms']);
    expect(pendingAcceptance(CURRENT)).toEqual([]);
    expect(canWithdraw(purpose({}))).toBe(false);
    const optional = purpose({ purpose: 'x', required: false, withdrawable: true });
    expect(canWithdraw(optional)).toBe(true);
    expect(canWithdraw({ ...optional, status: 'withdrawn' })).toBe(false);
    expect(canGive({ ...optional, status: 'withdrawn' })).toBe(true);
    expect(canGive(purpose({ status: 'none' }))).toBe(false);
  });

  it('V07: what changed in the chosen language, the link to the text, and the pages the gate leaves open', () => {
    const p = purpose({ changes: { bg: 'Ново.', en: 'New.' } });
    expect(changesText(p, 'en')).toBe('New.');
    expect(changesText(purpose({ changes: { bg: 'Ново.' } }), 'en')).toBe('Ново.');
    expect(changesText(purpose({}), 'bg')).toBeNull();
    expect(legalPath(p)).toBe('/legal/terms');
    expect(legalPath(purpose({ document: null }))).toBeNull();
    for (const open of [
      '/updated-terms',
      '/legal/terms',
      '/account',
      '/account/security',
      '/account-deleted',
      '/support',
    ]) {
      expect(gateExempt(open)).toBe(true);
    }
    for (const closed of ['/', '/accountant', '/legal', '/interview/1', '/updated-terms-x']) {
      expect(gateExempt(closed)).toBe(false);
    }
  });
});

describe('consents section of the account screen', () => {
  it('shows each purpose with status, version and time; a required one has no withdraw button', async () => {
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consent-terms')).toBeTruthy());
    const status = screen.getByTestId('consent-terms-status').textContent ?? '';
    expect(status).toContain('Прието');
    expect(status).toContain('Версия 2026-12');
    expect(status).toContain('2026');
    expect(screen.getByTestId('consent-privacy')).toBeTruthy();
    expect(screen.queryByTestId('consent-terms-withdraw')).toBeNull();
    expect(screen.queryByTestId('consent-terms-outdated')).toBeNull();
  });

  it('an unpublished text shows a translated name, never the raw "draft"', async () => {
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consent-privacy-status')).toBeTruthy());
    const status = screen.getByTestId('consent-privacy-status').textContent ?? '';
    expect(status).toContain('Версия чернова');
    expect(status).not.toContain('draft');
  });

  it('marks an older accepted version', async () => {
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consent-terms-outdated')).toBeTruthy());
    expect(screen.getByTestId('consent-terms-outdated').textContent).toContain('2026-12');
  });

  it('withdraws a withdrawable consent with the CSRF token and shows the new state', async () => {
    const optional = purpose({
      purpose: 'optional_test',
      required: false,
      withdrawable: true,
      version: '1',
      currentVersion: '1',
    });
    replies[`GET ${URL_}`] = { status: 200, body: overview([purpose({}), optional]) };
    replies[`POST ${URL_}`] = {
      status: 200,
      body: overview([purpose({}), { ...optional, status: 'withdrawn' }]),
    };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consent-optional_test-withdraw')).toBeTruthy());
    fireEvent.click(screen.getByTestId('consent-optional_test-withdraw'));
    await waitFor(() => expect(screen.getByTestId('consent-optional_test-give')).toBeTruthy());
    expect(posts()).toEqual([
      {
        method: 'POST',
        path: URL_,
        body: { purpose: 'optional_test', version: '1', decision: 'withdrawn' },
        csrf: 'csrf-1',
      },
    ]);
  });

  it('a refused decision shows its message', async () => {
    const optional = purpose({
      purpose: 'optional_test',
      required: false,
      withdrawable: true,
      version: '1',
      currentVersion: '1',
    });
    replies[`GET ${URL_}`] = { status: 200, body: overview([optional]) };
    replies[`POST ${URL_}`] = { status: 409, body: { code: 'withdrawal_not_allowed' } };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consent-optional_test-withdraw')).toBeTruthy());
    fireEvent.click(screen.getByTestId('consent-optional_test-withdraw'));
    await waitFor(() => expect(screen.getByTestId('consents-error')).toBeTruthy());
    expect(screen.getByTestId('consents-error').textContent).toContain('не може да се оттегли');
  });

  it('a failed load can be retried', async () => {
    // a 5xx is repeated twice by the query client before the error shows (api/query/queryRetry.ts)
    const failed = { status: 500, body: { code: 'upstream_error' } };
    replies[`GET ${URL_}`] = [failed, failed, failed, { status: 200, body: CURRENT }];
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('consents-load-error')).toBeTruthy());
    fireEvent.click(screen.getByTestId('consents-retry'));
    await waitFor(() => expect(screen.getByTestId('consent-terms')).toBeTruthy());
  });

  it('a 403 leaves the section out', async () => {
    replies[`GET ${URL_}`] = { status: 403, body: { code: 'owner_in_person_required' } };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('sessions-section')).toBeTruthy());
    await waitFor(() => expect(calls.some((c) => c.path === URL_)).toBe(true));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('consents-section')).toBeNull();
  });
});

describe('the updated-terms gate (flag account.consent_gate)', () => {
  it('flag off: nothing is asked and nobody is sent anywhere', async () => {
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    renderDom(<ConsentGate />);
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/me')).toBe(true));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.some((c) => c.path === URL_)).toBe(false);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('flag on and an older version: the person is sent to the updated-terms screen', async () => {
    setFlagOverride('account.consent_gate', true);
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    renderDom(<ConsentGate />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/updated-terms'));
    expect(consentAcceptanceRequired()).toBe(true);
  });

  it('V07: the legal texts and the account pages stay open while acceptance is due', async () => {
    setFlagOverride('account.consent_gate', true);
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    for (const path of ['/legal/terms', '/account', '/support']) {
      nav.path = path;
      router.replace.mockClear();
      renderDom(<ConsentGate />);
      await waitFor(() => expect(consentAcceptanceRequired()).toBe(true));
      // test-quality: allow-sleep proving that no redirect comes on an exempt page needs a short quiet window
      await new Promise((r) => setTimeout(r, 20));
      expect(router.replace).not.toHaveBeenCalled();
    }
  });

  it('V07: coming back to the app asks identity again', async () => {
    setFlagOverride('account.consent_gate', true);
    renderDom(<ConsentGate />);
    await waitFor(() => expect(calls.filter((c) => c.path === URL_)).toHaveLength(1));
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/updated-terms'));
    expect(calls.filter((c) => c.path === URL_)).toHaveLength(2);
  });

  it('V07: the screen shows the day, what changed, the link to the text and the way out', async () => {
    replies[`GET ${URL_}`] = { status: 200, body: MATERIAL };
    renderDom(<UpdatedTermsScreen />);
    await waitFor(() => expect(screen.getByTestId('updated-terms-terms')).toBeTruthy());
    expect(screen.getByTestId('updated-terms-terms-changes').textContent).toBe(
      'Нов раздел за плащанията.',
    );
    expect(screen.getByTestId('updated-terms-terms-effective').textContent).toContain('2027');
    fireEvent.click(screen.getByTestId('updated-terms-terms-read'));
    expect(router.push).toHaveBeenCalledWith('/legal/terms');
    expect(screen.getByTestId('updated-terms-refuse').textContent).toContain('Не си съгласен?');
    fireEvent.click(screen.getByTestId('updated-terms-account'));
    expect(router.push).toHaveBeenCalledWith('/account');
    expect(screen.getByTestId('updated-terms-sign-out')).toBeTruthy();
    expect(posts()).toEqual([]);
  });

  it('flag on and everything current: no redirect', async () => {
    setFlagOverride('account.consent_gate', true);
    renderDom(<ConsentGate />);
    await waitFor(() => expect(calls.some((c) => c.path === URL_)).toBe(true));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('the screen lists the new versions, needs the tick, accepts each and goes home', async () => {
    setConsentAcceptanceRequired(true);
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    replies[`POST ${URL_}`] = { status: 200, body: CURRENT };
    renderDom(<UpdatedTermsScreen />);
    await waitFor(() => expect(screen.getByTestId('updated-terms-terms')).toBeTruthy());
    expect(screen.getByTestId('updated-terms-terms').textContent).toContain('2026-12');
    expect(screen.queryByTestId('updated-terms-privacy')).toBeNull();
    fireEvent.click(screen.getByTestId('updated-terms-continue'));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(posts()).toEqual([]);
    fireEvent.click(screen.getByTestId('updated-terms-tick'));
    fireEvent.click(screen.getByTestId('updated-terms-continue'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(posts().map((c) => c.body)).toEqual([
      { purpose: 'terms', version: '2026-12', decision: 'given' },
    ]);
    expect(consentAcceptanceRequired()).toBe(false);
  });

  it('a failed save stays on the screen with a message', async () => {
    replies[`GET ${URL_}`] = { status: 200, body: OUTDATED };
    replies[`POST ${URL_}`] = { status: 409, body: { code: 'outdated_version' } };
    renderDom(<UpdatedTermsScreen />);
    await waitFor(() => expect(screen.getByTestId('updated-terms-tick')).toBeTruthy());
    fireEvent.click(screen.getByTestId('updated-terms-tick'));
    fireEvent.click(screen.getByTestId('updated-terms-continue'));
    await waitFor(() => expect(screen.getByTestId('updated-terms-error')).toBeTruthy());
    expect(router.replace).not.toHaveBeenCalledWith('/');
  });
});

describe('the person who does not agree (ЗЗП чл. 147б, ал. 2 and 3)', () => {
  it('names the three choices: accept, end the contract, or write to us to stay on the old terms', async () => {
    setFlagOverride('support.help_center', true);
    replies[`GET ${URL_}`] = { status: 200, body: MATERIAL };
    renderDom(<UpdatedTermsScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('updated-terms-stay')).toBeTruthy();
    });
    expect(screen.getByTestId('updated-terms-tick').textContent).toContain('Приемам');
    const refuse = screen.getByTestId('updated-terms-refuse').textContent;
    expect(refuse).toContain('прекратиш договора без такса');
    expect(refuse).toContain('останеш на условията, действали преди промяната');
    expect(refuse).toContain('един месец от получаването на известието');
    expect(refuse).toContain('пиши ни оттук');
    fireEvent.click(screen.getByTestId('updated-terms-write'));
    expect(router.push).toHaveBeenCalledWith('/support');
    expect(posts()).toEqual([]);
  });

  it('while there is no contact page, writing to us leads to the contact address in the terms', async () => {
    replies[`GET ${URL_}`] = { status: 200, body: MATERIAL };
    renderDom(<UpdatedTermsScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('updated-terms-write')).toBeTruthy();
    });
    expect(screen.getByTestId('updated-terms-write').textContent).toContain('раздел 1.1');
    fireEvent.click(screen.getByTestId('updated-terms-write'));
    expect(router.push).toHaveBeenCalledWith('/legal/terms');
  });

  it('offers no old terms to someone who never accepted any, or when only the privacy notice changed', () => {
    const never = purpose({ status: 'none', version: null, requiresAcceptance: true });
    const privacy = purpose({ purpose: 'privacy', document: 'privacy', requiresAcceptance: true });
    expect(mayKeepOldTerms([never, privacy])).toBe(false);
    expect(mayKeepOldTerms([privacy, purpose({ requiresAcceptance: true })])).toBe(true);
  });
});

describe('sign-up', () => {
  it('cannot be sent before the terms box is ticked, and sends the acceptance', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    replies['POST /api/v1/auth/register'] = { status: 202, body: { status: 'verification_sent' } };
    renderDom(<SignUp />);
    fireEvent.change(screen.getByTestId('email'), { target: { value: 'person@example.test' } });
    fireEvent.change(screen.getByTestId('password'), { target: { value: 'long enough pw' } });
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.some((c) => c.path === '/api/v1/auth/register')).toBe(false);
    fireEvent.click(screen.getByTestId('accept-terms'));
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    await waitFor(() => expect(screen.getByTestId('sent-title')).toBeTruthy());
    const sent = calls.find((c) => c.path === '/api/v1/auth/register');
    expect(sent?.body).toEqual({
      email: 'person@example.test',
      password: 'long enough pw',
      acceptTerms: true,
    });
  });
});
