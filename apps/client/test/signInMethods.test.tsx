// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import {
  deletionReturnOf,
  noticeOf,
  sectionVisible,
  signInView,
} from '../src/features/account/model/signIn';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
const search = vi.hoisted(() => ({ params: {} as Record<string, string | undefined> }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => search.params,
}));
const nav = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('../src/features/account/api/navigate', () => ({
  goTo: (url: string) => nav.urls.push(url),
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  csrf: string | null;
  body?: unknown;
}

const LINKED = '2026-11-20T08:00:00Z';
const PASSWORD = { method: 'password', linkedAt: null };
const GOOGLE = { method: 'google', linkedAt: LINKED };
const METHODS = '/api/v1/account/sign-in-methods';
const LINK = `${METHODS}/google`;

let calls: Call[];
let replies: Record<string, Reply>;

const methods = (list: unknown[], googleAvailable = true): Reply => ({
  status: 200,
  body: { methods: list, googleAvailable },
});

beforeEach(() => {
  calls = [];
  nav.urls = [];
  search.params = {};
  router.push.mockClear();
  router.setParams.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
    [`GET ${METHODS}`]: methods([PASSWORD]),
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      method,
      path,
      csrf: headers['x-csrf-token'] ?? null,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const gone = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const open = async (ready = 'signin-section') => {
  renderDom(<AccountScreen />);
  await waitFor(() => expect(screen.getByTestId('sessions-section')).toBeTruthy());
  await waitFor(() => expect(calls.some((c) => c.path === METHODS)).toBe(true));
  if (ready) await waitFor(() => expect(screen.getByTestId(ready)).toBeTruthy());
};

describe('sign-in methods section', () => {
  it('shows a loading indicator until the methods arrive', async () => {
    const answer = globalThis.fetch;
    const arrival = Promise.withResolvers<undefined>();
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (new URL(url).pathname === METHODS) await arrival.promise;
      return answer(url, init);
    });
    renderDom(<AccountScreen />);
    await waitFor(() => screen.getByTestId('signin-section'));
    expect(within(screen.getByTestId('signin-section')).getByLabelText('Зареждане')).toBeTruthy();
    arrival.resolve(undefined);
    await waitFor(() => screen.getByTestId('signin-password'));
    expect(within(screen.getByTestId('signin-section')).queryByLabelText('Зареждане')).toBeNull();
  });

  it('not available (404): the section is not on the page', async () => {
    replies[`GET ${METHODS}`] = { status: 404, body: { code: 'not_found' } };
    await open('');
    await waitFor(() => expect(screen.getByTestId('sessions-section')).toBeTruthy());
    gone('signin-section');
  });

  it('Google not available and not linked: hidden', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD], false);
    await open('');
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    gone('signin-section');
  });

  it('a failed load shows an error with a retry that loads again', async () => {
    replies[`GET ${METHODS}`] = { status: 500, body: { code: 'upstream_error' } };
    await open('signin-load-error');
    replies[`GET ${METHODS}`] = methods([PASSWORD]);
    fireEvent.click(screen.getByTestId('signin-retry'));
    await waitFor(() => expect(screen.getByTestId('signin-link')).toBeTruthy());
  });

  it('not linked: password set, a Link Google button', async () => {
    await open('signin-link');
    expect(text('signin-password')).toContain('Зададена');
    expect(text('signin-google')).toContain('Не е свързан');
    gone('signin-unlink');
    gone('signin-set-password-link');
  });

  it('linked: since the date and an Unlink button, no Link button', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE]);
    await open('signin-unlink');
    expect(text('signin-google')).toContain('Свързан от');
    expect(text('signin-google')).toContain('2026');
    gone('signin-link');
  });

  it('an account without a password says so and offers to set one', async () => {
    replies[`GET ${METHODS}`] = methods([GOOGLE]);
    await open('signin-unlink');
    expect(text('signin-password')).toContain('Нямаш парола');
    fireEvent.click(screen.getByTestId('signin-set-password-link'));
    expect(router.push).toHaveBeenCalledWith('/forgot-password');
  });

  it('a linked account keeps the section while Google is switched off, so it can unlink', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE], false);
    await open('signin-unlink');
  });
});

describe('link and unlink', () => {
  it('Link Google posts with the CSRF token and sends the window to the returned address', async () => {
    const url = 'http://localhost:8081/login/google/link?ticket=t1';
    replies[`POST ${LINK}`] = { status: 200, body: { url, expiresAt: '2026-11-24T10:10:00Z' } };
    await open('signin-link');
    fireEvent.click(screen.getByTestId('signin-link'));
    await waitFor(() => expect(nav.urls).toEqual([url]));
    expect(calls.find((c) => c.method === 'POST' && c.path === LINK)?.csrf).toBe('csrf-1');
    // the web names no app way back: identity returns the window to /account/security
    expect(calls.find((c) => c.method === 'POST' && c.path === LINK)?.body).toBeUndefined();
  });

  it.each([
    [409, 'already_linked', 'вече е свързан'],
    [403, 'not_allowed_for_staff', 'Служебните'],
  ])(
    'Link refused %i %s shows a readable message and stays on the page',
    async (status, code, part) => {
      replies[`POST ${LINK}`] = { status, body: { code } };
      await open('signin-link');
      fireEvent.click(screen.getByTestId('signin-link'));
      await waitFor(() => expect(screen.getByTestId('signin-error')).toBeTruthy());
      expect(text('signin-error')).toContain(part);
      expect(nav.urls).toEqual([]);
    },
  );

  it('Unlink needs a second step; no is a way back and nothing is sent', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE]);
    await open('signin-unlink');
    fireEvent.click(screen.getByTestId('signin-unlink'));
    expect(screen.getByTestId('signin-unlink-confirm')).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByTestId('signin-unlink-no'));
    gone('signin-unlink-confirm');
    expect(screen.getByTestId('signin-unlink')).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('moves focus to the confirm button, and back to Unlink when it is cancelled', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE]);
    await open('signin-unlink');
    fireEvent.click(screen.getByTestId('signin-unlink'));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('signin-unlink-yes')),
    );
    fireEvent.click(screen.getByTestId('signin-unlink-no'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('signin-unlink')));
  });

  it('confirming deletes, reloads and shows the not-linked state', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE]);
    replies[`DELETE ${LINK}`] = { status: 204 };
    await open('signin-unlink');
    fireEvent.click(screen.getByTestId('signin-unlink'));
    replies[`GET ${METHODS}`] = methods([PASSWORD]);
    fireEvent.click(screen.getByTestId('signin-unlink-yes'));
    await waitFor(() => expect(screen.getByTestId('signin-link')).toBeTruthy());
    expect(calls.find((c) => c.method === 'DELETE')?.csrf).toBe('csrf-1');
  });

  it('409 last_sign_in_method explains and links to setting a password', async () => {
    replies[`GET ${METHODS}`] = methods([GOOGLE]);
    replies[`DELETE ${LINK}`] = { status: 409, body: { code: 'last_sign_in_method' } };
    await open('signin-unlink');
    fireEvent.click(screen.getByTestId('signin-unlink'));
    fireEvent.click(screen.getByTestId('signin-unlink-yes'));
    await waitFor(() => expect(screen.getByTestId('signin-last-method')).toBeTruthy());
    expect(text('signin-last-method')).toContain('единственият ти начин');
    expect(screen.getByTestId('signin-unlink')).toBeTruthy();
    fireEvent.click(screen.getByTestId('signin-set-password'));
    expect(router.push).toHaveBeenCalledWith('/forgot-password');
  });
});

describe('return notices from ?google=', () => {
  it('linked: shows the success notice once and clears the query', async () => {
    search.params = { google: 'linked' };
    await open();
    expect(text('google-notice-text')).toContain('Google е свързан');
    expect(router.setParams).toHaveBeenCalledWith({ google: undefined });
    fireEvent.click(screen.getByTestId('google-notice-close'));
    gone('google-notice');
  });

  it.each([
    ['google_in_use', 'вече е свързан с друг'],
    ['google_unverified', 'не потвърди'],
    ['google_not_allowed', 'не може да влиза'],
    ['google_already_linked', 'вече е свързан'],
    ['google_cancelled', 'отказа'],
    ['google_unavailable', 'не е достъпен'],
    ['google_failed', 'Не успяхме'],
  ])('%s shows a readable message', async (reason, part) => {
    search.params = { google: reason };
    await open();
    expect(text('google-notice-text')).toContain(part);
    expect(screen.getByTestId('google-notice-text').getAttribute('role')).toBe('alert');
  });

  it('an unknown value shows nothing', async () => {
    search.params = { google: '<script>' };
    await open();
    gone('google-notice');
  });

  it('the notice shows even when the section is hidden (Google off)', async () => {
    search.params = { google: 'google_unavailable' };
    replies[`GET ${METHODS}`] = { status: 404, body: { code: 'not_found' } };
    await open('');
    await waitFor(() => expect(screen.getByTestId('google-notice')).toBeTruthy());
    gone('signin-section');
  });
});

describe('model', () => {
  it('builds the view and the notice', () => {
    const view = signInView({ methods: [GOOGLE] as never, googleAvailable: false });
    expect(view).toEqual({ hasPassword: false, googleLinkedAt: LINKED, googleAvailable: false });
    expect(sectionVisible(view)).toBe(true);
    expect(
      sectionVisible({ hasPassword: true, googleLinkedAt: undefined, googleAvailable: false }),
    ).toBe(false);
    expect(noticeOf(['linked', 'x'])).toBe('linked');
    expect(noticeOf(undefined)).toBeUndefined();
  });
});

describe('deleting an account without a password', () => {
  const REAUTH = '/api/v1/account/deletion/reauthentication';
  const DELETION = '/api/v1/account/deletion';
  const CONFIRM_URL = 'http://localhost:8081/login/google/confirm?ticket=t';

  beforeEach(() => {
    replies[`GET ${METHODS}`] = methods([GOOGLE]);
    replies[`POST ${REAUTH}`] = {
      status: 200,
      body: { url: CONFIRM_URL, expiresAt: '2026-11-24T10:10:00Z' },
    };
    replies[`POST ${DELETION}`] = { status: 202, body: { status: 'erasure_started' } };
    replies['POST /api/v1/auth/logout'] = { status: 204 };
    router.replace.mockClear();
  });

  it('asks for Google instead of a password and sends the window to the confirmation page', async () => {
    await open();
    fireEvent.click(screen.getByTestId('delete-start'));
    await waitFor(() => expect(screen.getByTestId('delete-google')).toBeTruthy());
    gone('delete-password');
    gone('delete-confirm');
    expect(text('delete-google-hint')).toContain('Google');
    fireEvent.click(screen.getByTestId('delete-google'));
    await waitFor(() => expect(nav.urls).toEqual([CONFIRM_URL]));
    expect(calls.find((c) => c.path === REAUTH)?.csrf).toBe('csrf-1');
    expect(calls.find((c) => c.path === REAUTH)?.body).toBeUndefined();
    expect(calls.some((c) => c.path === DELETION)).toBe(false);
  });

  it('back from Google confirmed: deletes without a password, signs out and clears the query', async () => {
    search.params = { deletion: 'reauthenticated' };
    await open();
    await waitFor(() => expect(screen.getByTestId('delete-google-confirmed')).toBeTruthy());
    expect(router.setParams).toHaveBeenCalledWith({ deletion: undefined });
    gone('delete-password');
    fireEvent.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/account-deleted'));
    expect(calls.filter((c) => c.path === DELETION)).toHaveLength(1);
  });

  it('a proof that no longer counts asks for Google again', async () => {
    search.params = { deletion: 'reauthenticated' };
    replies[`POST ${DELETION}`] = { status: 403, body: { code: 'reauthentication_required' } };
    await open();
    await waitFor(() => expect(screen.getByTestId('delete-google-confirmed')).toBeTruthy());
    fireEvent.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(screen.getByTestId('delete-google')).toBeTruthy());
    expect(text('delete-google-notice')).toContain('Google');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('another Google account: says so, nothing is deleted', async () => {
    search.params = { deletion: 'google_other_account' };
    await open();
    await waitFor(() => expect(screen.getByTestId('delete-google-notice')).toBeTruthy());
    expect(text('delete-google-notice')).toContain('Нищо не е изтрито');
    gone('delete-confirm');
    expect(calls.some((c) => c.path === DELETION)).toBe(false);
  });

  it('an unknown value opens nothing', async () => {
    search.params = { deletion: 'deleted' };
    await open();
    gone('delete-google');
    expect(screen.getByTestId('delete-start')).toBeTruthy();
  });

  it('reads the way back', () => {
    expect(deletionReturnOf('reauthenticated')).toBe('reauthenticated');
    expect(deletionReturnOf(['google_cancelled', 'x'])).toBe('google_cancelled');
    expect(deletionReturnOf('linked')).toBeUndefined();
    expect(deletionReturnOf(undefined)).toBeUndefined();
  });
});

describe('G17: a recent sign-in before changing how the account signs in', () => {
  const REAUTH = '/api/v1/account/reauthentication';
  const REQUIRED: Reply = { status: 403, body: { code: 'reauthentication_required' } };
  const url = 'http://localhost:8081/login/google/link?ticket=t2';

  it('Link asks for the password, then links without a second click', async () => {
    replies[`POST ${LINK}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 200, body: { recentUntil: '2026-11-24T10:05:00Z' } };
    await open('signin-link');
    fireEvent.click(screen.getByTestId('signin-link'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    expect(text('reauth-prompt')).toContain('въведи отново паролата си');
    gone('signin-error');
    expect(screen.getByTestId('reauth-confirm').getAttribute('aria-disabled')).toBe('true');
    replies[`POST ${LINK}`] = { status: 200, body: { url, expiresAt: '2026-11-24T10:10:00Z' } };
    fireEvent.change(screen.getByTestId('reauth-password'), { target: { value: 'typed-again' } });
    fireEvent.click(screen.getByTestId('reauth-confirm'));
    await waitFor(() => expect(nav.urls).toEqual([url]));
    const sent = calls.filter((c) => c.method === 'POST' && c.path === REAUTH);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ password: 'typed-again' });
    expect(sent[0]!.csrf).toBe('csrf-1');
    gone('reauth-prompt');
  });

  it('a wrong password says so, clears the field and keeps the change waiting', async () => {
    replies[`POST ${LINK}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 403, body: { code: 'wrong_password' } };
    await open('signin-link');
    fireEvent.click(screen.getByTestId('signin-link'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    fireEvent.change(screen.getByTestId('reauth-password'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByTestId('reauth-confirm'));
    await waitFor(() => expect(text('reauth-prompt')).toContain('Паролата не е вярна.'));
    expect((screen.getByTestId('reauth-password') as HTMLInputElement).value).toBe('');
    expect(calls.filter((c) => c.method === 'POST' && c.path === LINK)).toHaveLength(1);
    expect(nav.urls).toEqual([]);
  });

  it('Unlink asks for the password after the yes, unlinks after it, and cancel sends nothing more', async () => {
    replies[`GET ${METHODS}`] = methods([PASSWORD, GOOGLE]);
    replies[`DELETE ${LINK}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 200, body: { recentUntil: '2026-11-24T10:05:00Z' } };
    await open('signin-unlink');
    fireEvent.click(screen.getByTestId('signin-unlink'));
    fireEvent.click(screen.getByTestId('signin-unlink-yes'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    fireEvent.click(screen.getByTestId('reauth-cancel'));
    gone('reauth-prompt');
    expect(calls.some((c) => c.path === REAUTH)).toBe(false);

    fireEvent.click(screen.getByTestId('signin-unlink'));
    fireEvent.click(screen.getByTestId('signin-unlink-yes'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    replies[`DELETE ${LINK}`] = { status: 204 };
    replies[`GET ${METHODS}`] = methods([PASSWORD]);
    fireEvent.change(screen.getByTestId('reauth-password'), { target: { value: 'typed-again' } });
    fireEvent.click(screen.getByTestId('reauth-confirm'));
    await waitFor(() => expect(screen.getByTestId('signin-link')).toBeTruthy());
    expect(calls.filter((c) => c.method === 'DELETE' && c.path === LINK)).toHaveLength(3);
  });
});
