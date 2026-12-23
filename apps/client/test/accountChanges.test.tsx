// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { emailChangeTokenOf } from '../src/features/account/model/accountChanges';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
const search = vi.hoisted(() => ({ params: {} as Record<string, string | undefined> }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => search.params,
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  csrf: string | null;
  body?: unknown;
}

const PASSWORD = '/api/v1/account/password';
const EMAIL = '/api/v1/account/email-change';
const CONFIRM = '/api/v1/account/email-change/confirm';
const REAUTH = '/api/v1/account/reauthentication';
const REQUIRED: Reply = { status: 403, body: { code: 'reauthentication_required' } };
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
const NEW_ADDRESS = 'new-address@example.test';

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  search.params = {};
  router.replace.mockClear();
  router.push.mockClear();
  router.setParams.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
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
const posted = (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);
const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const open = async () => {
  renderDom(<AccountScreen />);
  await waitFor(() => expect(screen.getByTestId('password-change-section')).toBeTruthy());
};

describe('G17a: change password', () => {
  it('saves the new password with the CSRF token and says how many devices were signed out', async () => {
    replies[`POST ${PASSWORD}`] = { status: 200, body: { ended: 2 } };
    await open();
    fireEvent.click(screen.getByTestId('password-change-open'));
    expect(screen.getByTestId('password-change-save').getAttribute('aria-disabled')).toBe('true');
    type('password-change-new', 'a much longer passphrase 42');
    fireEvent.click(screen.getByTestId('password-change-save'));
    await waitFor(() => expect(screen.getByTestId('password-change-done')).toBeTruthy());
    expect(text('password-change-done')).toContain('(2)');
    expect(posted(PASSWORD)[0]!.body).toEqual({ newPassword: 'a much longer passphrase 42' });
    expect(posted(PASSWORD)[0]!.csrf).toBe('csrf-1');
    gone('password-change-form');
    // this device stays signed in
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('asks for the current password when identity wants a recent sign-in, then saves without a second click', async () => {
    replies[`POST ${PASSWORD}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 200, body: { recentUntil: '2026-12-18T10:05:00Z' } };
    await open();
    fireEvent.click(screen.getByTestId('password-change-open'));
    type('password-change-new', 'a much longer passphrase 42');
    fireEvent.click(screen.getByTestId('password-change-save'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    gone('field-error');
    replies[`POST ${PASSWORD}`] = { status: 200, body: { ended: 0 } };
    type('reauth-password', 'current-password');
    fireEvent.click(screen.getByTestId('reauth-confirm'));
    await waitFor(() => expect(screen.getByTestId('password-change-done')).toBeTruthy());
    expect(posted(REAUTH)[0]!.body).toEqual({ password: 'current-password' });
    expect(posted(PASSWORD)).toHaveLength(2);
    gone('reauth-prompt');
  });

  it('a weak password is explained in Bulgarian; an account without a password is sent to set one', async () => {
    replies[`POST ${PASSWORD}`] = { status: 400, body: { code: 'weak_password' } };
    await open();
    fireEvent.click(screen.getByTestId('password-change-open'));
    type('password-change-new', 'short');
    fireEvent.click(screen.getByTestId('password-change-save'));
    await waitFor(() => expect(text('field-error')).toContain('по-дълга'));
    replies[`POST ${PASSWORD}`] = { status: 409, body: { code: 'no_password' } };
    type('password-change-new', 'a much longer passphrase 42');
    fireEvent.click(screen.getByTestId('password-change-save'));
    await waitFor(() => expect(screen.getByTestId('password-change-set-password')).toBeTruthy());
    fireEvent.click(screen.getByTestId('password-change-set-password'));
    expect(router.push).toHaveBeenCalledWith('/forgot-password');
  });
});

describe('G17a: change e-mail', () => {
  it('sends the trimmed new address and says a link went out, without claiming the address is free', async () => {
    replies[`POST ${EMAIL}`] = {
      status: 202,
      body: { status: 'verification_sent', expiresAt: '2026-12-19T10:00:00Z' },
    };
    await open();
    fireEvent.click(screen.getByTestId('email-change-open'));
    type('email-change-new', `  ${NEW_ADDRESS} `);
    fireEvent.click(screen.getByTestId('email-change-send'));
    await waitFor(() => expect(screen.getByTestId('email-change-sent')).toBeTruthy());
    expect(text('email-change-sent')).toContain('Ако адресът може да се използва');
    expect(posted(EMAIL)[0]!.body).toEqual({ email: NEW_ADDRESS });
    expect(posted(EMAIL)[0]!.csrf).toBe('csrf-1');
  });

  it('asks for the password first when identity wants a recent sign-in; same address is explained', async () => {
    replies[`POST ${EMAIL}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 200, body: { recentUntil: '2026-12-18T10:05:00Z' } };
    await open();
    fireEvent.click(screen.getByTestId('email-change-open'));
    type('email-change-new', NEW_ADDRESS);
    fireEvent.click(screen.getByTestId('email-change-send'));
    await waitFor(() => expect(screen.getByTestId('reauth-prompt')).toBeTruthy());
    replies[`POST ${EMAIL}`] = { status: 400, body: { code: 'same_email' } };
    type('reauth-password', 'current-password');
    fireEvent.click(screen.getByTestId('reauth-confirm'));
    await waitFor(() => expect(text('field-error')).toContain('вече е имейлът'));
    expect(posted(EMAIL)).toHaveLength(2);
  });

  it('the link from the new address confirms once, clears the query and reads the account again', async () => {
    replies[`POST ${CONFIRM}`] = { status: 200, body: { ended: 1 } };
    search.params = { emailChange: TOKEN };
    await open();
    await waitFor(() => expect(screen.getByTestId('email-confirm-text')).toBeTruthy());
    expect(text('email-confirm-text')).toContain('Имейлът ти е сменен');
    expect(posted(CONFIRM)).toHaveLength(1);
    expect(posted(CONFIRM)[0]!.body).toEqual({ token: TOKEN });
    expect(router.setParams).toHaveBeenCalledWith({ emailChange: undefined });
    await waitFor(() =>
      expect(calls.filter((c) => c.path === '/api/v1/me').length).toBeGreaterThan(1),
    );
    fireEvent.click(screen.getByTestId('email-confirm-close'));
    gone('email-confirm');
  });

  it('a link that no longer works says so; a malformed one is never sent', async () => {
    replies[`POST ${CONFIRM}`] = { status: 400, body: { code: 'invalid_token' } };
    search.params = { emailChange: TOKEN };
    await open();
    await waitFor(() => expect(text('email-confirm-text')).toContain('не е валидна'));
    expect(emailChangeTokenOf('a b')).toBeUndefined();
    expect(emailChangeTokenOf(['short'])).toBeUndefined();
    expect(emailChangeTokenOf([TOKEN, 'x'])).toBe(TOKEN);
  });

  it('opened while signed out: says to sign in first and stays', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    search.params = { emailChange: TOKEN };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('email-confirm-sign-in-first')).toBeTruthy());
    expect(router.replace).not.toHaveBeenCalled();
    expect(posted(CONFIRM)).toHaveLength(0);
  });
});
